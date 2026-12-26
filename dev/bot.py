import os
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

import discord
from discord import app_commands

HERE = Path(__file__).parent
UNITS = {"m": 1, "h": 60, "d": 1440}
MAX_MUTE = 28 * 1440  # Discord's limit


def load_env(path):
    if not path.exists():
        return
    for line in path.read_text("utf-8").splitlines():
        key, found, value = line.partition("=")
        if found and not key.lstrip().startswith("#"):
            os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


def parse_minutes(text):
    text = text.strip().lower()
    number, unit = text[:-1], text[-1:]
    if unit not in UNITS or not (number.isascii() and number.isdigit()) or len(number) > 6:
        return None
    minutes = int(number) * UNITS[unit]
    return minutes if 1 <= minutes <= MAX_MUTE else None


def refusal(actor, target, guild):
    # Discord checks the bot's role order here, not the caller's.
    if target.id == actor.id:
        return "You can't do that to yourself."
    if target.id == guild.me.id:
        return "I can't do that to myself."
    if target.id == guild.owner_id:
        return "I can't do that to the server owner."
    if isinstance(target, discord.Member):
        if actor.id != guild.owner_id and target.top_role >= actor.top_role:
            return "That member's role is the same as or higher than yours."
        if target.top_role >= guild.me.top_role:
            return "That member's role is the same as or higher than mine. Move my role up in Server Settings."
    return None


def find_players(name, limit=5):
    data = Path(os.environ.get("RONOVI_DATA") or HERE / "data") / "ronovi.db"
    like = "%" + "".join("\\" + c if c in "\\%_" else c for c in name) + "%"
    db = sqlite3.connect(f"{data.resolve().as_uri()}?mode=ro", uri=True)
    try:
        db.row_factory = sqlite3.Row
        return db.execute(
            "SELECT id, username, displayName, verified, createdAt FROM users"
            " WHERE username LIKE ? ESCAPE '\\' OR displayName LIKE ? ESCAPE '\\'"
            " ORDER BY username = ? COLLATE NOCASE DESC, LENGTH(username), id LIMIT ?",
            (like, like, name, limit),
        ).fetchall()
    finally:
        db.close()


Reason = app_commands.Range[str, 1, 300]


async def moderate(interaction, target, reason, action, done):
    problem = refusal(interaction.user, target, interaction.guild)
    if problem:
        return await interaction.response.send_message(problem, ephemeral=True)
    await interaction.response.defer(ephemeral=True)
    await action(f"{interaction.user} ({interaction.user.id}): {reason}")
    await interaction.followup.send(f"{done} {target.mention}. Reason: {reason}", ephemeral=True)


@app_commands.command(description="Mute a member for a while")
@app_commands.describe(member="Who to mute", length="How long: 10m, 2h or 7d (up to 28d)", reason="Why")
@app_commands.guild_only()
@app_commands.default_permissions(moderate_members=True)
@app_commands.checks.has_permissions(moderate_members=True)
@app_commands.checks.bot_has_permissions(moderate_members=True)
async def mute(interaction: discord.Interaction, member: discord.Member, length: str, reason: Reason):
    minutes = parse_minutes(length)
    if minutes is None:
        return await interaction.response.send_message("Give a length like 10m, 2h or 7d, up to 28d.", ephemeral=True)
    # Discord ignores timeouts on administrators instead of reporting an error.
    if member.guild_permissions.administrator:
        return await interaction.response.send_message("Administrators can't be muted.", ephemeral=True)
    await moderate(interaction, member, reason, lambda why: member.timeout(timedelta(minutes=minutes), reason=why), f"Muted for {length.strip().lower()}:")


@app_commands.command(description="Kick a member")
@app_commands.describe(member="Who to kick", reason="Why")
@app_commands.guild_only()
@app_commands.default_permissions(kick_members=True)
@app_commands.checks.has_permissions(kick_members=True)
@app_commands.checks.bot_has_permissions(kick_members=True)
async def kick(interaction: discord.Interaction, member: discord.Member, reason: Reason):
    await moderate(interaction, member, reason, lambda why: member.kick(reason=why), "Kicked")


@app_commands.command(description="Ban someone, even if they already left")
@app_commands.describe(user="Who to ban", reason="Why")
@app_commands.guild_only()
@app_commands.default_permissions(ban_members=True)
@app_commands.checks.has_permissions(ban_members=True)
@app_commands.checks.bot_has_permissions(ban_members=True)
async def ban(interaction: discord.Interaction, user: discord.User, reason: Reason):
    await moderate(interaction, user, reason, lambda why: interaction.guild.ban(user, reason=why, delete_message_seconds=0), "Banned")


@app_commands.command(description="Search for a Ronovi player")
@app_commands.describe(name="Username or display name")
@app_commands.checks.cooldown(5, 15)
async def player(interaction: discord.Interaction, name: app_commands.Range[str, 1, 50]):
    found = find_players(name.strip())
    if not found:
        return await interaction.response.send_message("No players found.", ephemeral=True)
    embed = discord.Embed(title="Players", color=0x335FFF)
    for row in found:
        joined = datetime.fromtimestamp(row["createdAt"] / 1000, timezone.utc)
        verified = " · Verified" if row["verified"] else ""
        embed.add_field(
            name=discord.utils.escape_markdown(row["displayName"]),
            value=f"@{discord.utils.escape_markdown(row['username'])} · member {row['id']}{verified}\nJoined {discord.utils.format_dt(joined, 'D')}",
            inline=False,
        )
    await interaction.response.send_message(embed=embed, ephemeral=True)


async def on_error(interaction, error):
    cause = getattr(error, "original", error)
    if isinstance(error, app_commands.MissingPermissions):
        text = "You don't have permission to do that."
    elif isinstance(error, app_commands.BotMissingPermissions):
        text = "I'm missing the permission for that. Check my role in Server Settings."
    elif isinstance(error, app_commands.CommandOnCooldown):
        text = f"Try again in {error.retry_after:.0f} seconds."
    elif isinstance(cause, discord.Forbidden):
        text = "Discord refused. My role needs to be above theirs."
    else:
        text = "Something went wrong. Try again."
        print(f"/{interaction.command.name if interaction.command else '?'} failed: {cause!r}")
    send = interaction.followup.send if interaction.response.is_done() else interaction.response.send_message
    await send(text, ephemeral=True)


class Bot(discord.Client):
    def __init__(self):
        super().__init__(intents=discord.Intents(guilds=True), allowed_mentions=discord.AllowedMentions.none())
        self.tree = app_commands.CommandTree(self)
        self.tree.on_error = on_error
        for command in (mute, ban, kick, player):
            self.tree.add_command(command)

    async def setup_hook(self):
        await self.tree.sync()

    async def on_ready(self):
        permissions = discord.Permissions(kick_members=True, ban_members=True, moderate_members=True)
        print(f"{self.user} is online in {len(self.guilds)} server(s).")
        print("Invite:", discord.utils.oauth_url(self.application_id, permissions=permissions))


if __name__ == "__main__":
    load_env(HERE / ".env")
    token = os.environ.get("DISCORD_BOT_TOKEN")
    if not token:
        raise SystemExit("DISCORD_BOT_TOKEN is missing from dev/.env")
    try:
        Bot().run(token)
    except discord.LoginFailure:
        raise SystemExit("Discord rejected DISCORD_BOT_TOKEN")
