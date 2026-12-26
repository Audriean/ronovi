using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Rbx.Api.Data;
using Rbx.Api.Infrastructure;

namespace Rbx.Api.Site;

[ApiController]
public class NotificationPreferencesController(AppDb db) : ControllerBase
{
    const string Key = "notificationPreferences";

    record Type(NotificationCategory Category, string Name, string Title, string Description);
    record Group(string Name, string Title, string Description, Type[] Types);

    static readonly Group[] Groups =
    [
        new("Friends", "Connections", "Friend requests and new connections.",
        [
            new(NotificationCategory.FriendRequestReceived, "FriendRequestReceived", "Friend requests", "Someone sends you a friend request."),
            new(NotificationCategory.FriendRequestAccepted, "FriendRequestAccepted", "Accepted friend requests", "Someone accepts your friend request."),
        ]),
        new("Messages", "Messages", "Private messages sent to your inbox.",
        [
            new(NotificationCategory.PrivateMessageReceived, "PrivateMessageReceived", "New messages", "You receive a private message."),
        ]),
        new("Communities", "Communities", "Activity in communities you belong to or manage.",
        [
            new(NotificationCategory.GroupJoinRequestReceived, "GroupJoinRequestReceived", "Join requests", "Someone asks to join a community you manage."),
            new(NotificationCategory.GroupJoinRequestAccepted, "GroupJoinRequestAccepted", "Accepted join requests", "A community accepts your join request."),
        ]),
        new("Marketplace", "Marketplace", "Sales of the items you create.",
        [
            new(NotificationCategory.ItemSold, "ItemSold", "Item sales", "Someone buys one of your items."),
        ]),
        new("Membership", "Ronovi Plus", "Your Ronovi Plus membership and Robux stipend.",
        [
            new(NotificationCategory.PremiumStarted, "PremiumStarted", "Membership started", "Your Ronovi Plus membership starts or renews."),
            new(NotificationCategory.PremiumStipend, "PremiumStipend", "Robux stipend", "Your monthly Robux stipend arrives."),
            new(NotificationCategory.PremiumExpired, "PremiumExpired", "Membership ended", "Your Ronovi Plus membership ends."),
        ]),
    ];

    static JsonObject Parse(string settings)
    {
        try { return JsonNode.Parse(settings) as JsonObject ?? new JsonObject(); } catch { return new JsonObject(); }
    }

    internal static bool Wants(string settings, NotificationCategory category) =>
        Parse(settings)[Key]?[category.ToString()]?.GetValue<string>() is not "None";

    [HttpGet("/_h/notifications/v2/notifications/grouped-notification-preferences")]
    public async Task<object> Grouped()
    {
        var me = HttpContext.RequireUser();
        var settings = await db.Users.AsNoTracking().Where(u => u.Id == me.Id).Select(u => u.Settings).FirstAsync();
        return new
        {
            notificationPreferences = Groups.Select(g => new
            {
                groupName = g.Name, localizedGroupName = g.Title, localizedGroupDescription = g.Description,
                restrictedAccess = false, parentalControlsEnabled = false, parentalControlsMessage = (string?)null,
                notificationChannelAggregateSettings = (object?)null, notificationDndPreferences = (object?)null,
                notificationTypePreferences = g.Types.Select(t => new
                {
                    notificationTypeName = t.Name, localizedNotificationTypeName = t.Title, localizedNotificationTypeDescriptor = t.Description,
                    notificationChannelPreferences = new[] { new { notificationChannel = "Stream", preferenceStatus = Wants(settings, t.Category) ? "All" : "None" } },
                }),
            }),
        };
    }

    [HttpGet("/_h/notifications/v2/notifications/experience-preferences")]
    public object ExperiencePreferences() => new { experiencePreferences = new { groupName = "Experiences", localizedGroupName = "Experiences", restrictedAccess = true } };

    [HttpGet("/_h/notifications/v2/notifications/group-shout-preferences")]
    public object GroupShoutPreferences() => new { groupShoutPreferences = new { groupName = "CommunityShouts", localizedGroupName = "Community shouts", restrictedAccess = true } };

    public record Update(string? NotificationType, string? NotificationChannel, string? PreferenceStatus);
    public record UpdateRequest(Update[]? UpdatedPreferences);

    [HttpPost("/_h/notifications/v2/notifications/notification-preferences")]
    public async Task<object> Save([FromBody] UpdateRequest body)
    {
        var me = HttpContext.RequireUser();
        var user = await db.Users.FirstAsync(u => u.Id == me.Id);
        var settings = Parse(user.Settings);
        var prefs = settings[Key] as JsonObject ?? new JsonObject();
        foreach (var u in body.UpdatedPreferences ?? [])
        {
            var type = Groups.SelectMany(g => g.Types).FirstOrDefault(t => t.Name == u.NotificationType)
                ?? throw ApiException.BadRequest(1, "Unknown notification type.");
            if (u.PreferenceStatus is not ("All" or "Personalized" or "None")) throw ApiException.BadRequest(2, "Invalid preference status.");
            if (u.PreferenceStatus == "None") prefs[type.Category.ToString()] = "None"; else prefs.Remove(type.Category.ToString());
        }
        settings[Key] = prefs;
        user.Settings = settings.ToJsonString();
        await db.SaveChangesAsync();
        return new { };
    }
}
