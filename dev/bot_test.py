import os
import sqlite3
import tempfile
import unittest
from datetime import timedelta
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import discord
from discord import app_commands

import bot


def member(id, role, admin=False):
    m = MagicMock(spec=discord.Member)
    m.id, m.top_role, m.mention = id, role, f"<@{id}>"
    m.guild_permissions = discord.Permissions(administrator=admin)
    m.timeout, m.kick = AsyncMock(), AsyncMock()
    return m


def interaction(actor):
    i = MagicMock()
    i.user, i.guild.owner_id = actor, 99
    i.guild.me = member(1, 50)
    i.guild.ban = AsyncMock()
    i.response.send_message = i.response.defer = AsyncMock()
    i.followup.send = AsyncMock()
    return i


class Moderation(unittest.IsolatedAsyncioTestCase):
    async def test_actions_run_when_allowed(self):
        i, target = interaction(member(2, 30)), member(3, 10)
        await bot.mute.callback(i, target, "2h", "spam")
        self.assertEqual(target.timeout.await_args.args, (timedelta(hours=2),))
        await bot.kick.callback(i, target, "spam")
        target.kick.assert_awaited_once()
        await bot.ban.callback(i, target, "spam")
        self.assertIn("(2): spam", i.guild.ban.await_args.kwargs["reason"])

    async def test_protected_targets_are_refused(self):
        i = interaction(member(2, 30))
        for target in (member(2, 30), member(1, 50), member(99, 5), member(4, 30), member(5, 40)):
            await bot.mute.callback(i, target, "2h", "x")
            await bot.kick.callback(i, target, "x")
            await bot.ban.callback(i, target, "x")
            target.timeout.assert_not_awaited()
            target.kick.assert_not_awaited()
        i.guild.ban.assert_not_awaited()
        self.assertIn("higher than mine", bot.refusal(member(99, 0), member(6, 60), i.guild))

    async def test_people_who_left_can_be_banned_and_admins_not_muted(self):
        i = interaction(member(2, 30))
        gone = MagicMock(spec=discord.User, id=7, mention="<@7>")
        await bot.ban.callback(i, gone, "x")
        i.guild.ban.assert_awaited_once()
        admin = member(8, 10, admin=True)
        await bot.mute.callback(i, admin, "1h", "x")
        admin.timeout.assert_not_awaited()

    async def test_commands_and_permission_checks(self):
        client = bot.Bot()
        self.assertEqual({c.name for c in client.tree.get_commands()}, {"mute", "ban", "kick", "player"})
        for command, need in ((bot.mute, "moderate_members"), (bot.kick, "kick_members"), (bot.ban, "ban_members")):
            i = MagicMock(permissions=discord.Permissions.none(), app_permissions=discord.Permissions.none())
            raised = set()
            for check in command.checks:
                try:
                    check(i)
                except app_commands.CheckFailure as error:
                    raised.add(type(error))
            self.assertEqual(raised, {app_commands.MissingPermissions, app_commands.BotMissingPermissions})
            self.assertTrue(getattr(command.default_permissions, need))
            self.assertTrue(command.guild_only)


class Lookup(unittest.TestCase):
    def test_lengths(self):
        self.assertEqual([bot.parse_minutes(t) for t in ("10m", "2H", "28d")], [10, 120, 40320])
        for bad in ("", "m", "0m", "29d", "-5m", "1.5h", "10", "²m"):
            self.assertIsNone(bot.parse_minutes(bad), bad)

    def test_player_search(self):
        with tempfile.TemporaryDirectory() as folder:
            db = sqlite3.connect(Path(folder) / "ronovi.db")
            db.execute("CREATE TABLE users (id INTEGER, username TEXT, displayName TEXT, verified INTEGER, createdAt INTEGER)")
            db.executemany("INSERT INTO users VALUES (?, ?, ?, 0, 0)", [(1, "Alexander", "Al"), (2, "Alex", "Lex"), (3, "Sam", "x_y")])
            db.commit()
            db.close()
            os.environ["RONOVI_DATA"] = folder
            self.assertEqual([r["id"] for r in bot.find_players("alex")], [2, 1])
            self.assertEqual([r["id"] for r in bot.find_players("_")], [3])
            self.assertEqual(bot.find_players("%"), [])


if __name__ == "__main__":
    unittest.main()
