namespace Rbx.Api.Site;

             
                                                                                               
                                                                                            
                                                                                     
              
public static class ChromeTrim
{
    static System.Text.RegularExpressions.Regex Minified(string template) =>
        new(System.Text.RegularExpressions.Regex.Escape(template).Replace("§", @"[\w$]+"), System.Text.RegularExpressions.RegexOptions.Compiled);

    static readonly System.Text.RegularExpressions.Regex NavBlock = Minified("blog:{url:(0,§.getAbsoluteUrl)(\"https://blog.roblox.com\"),idSelector:\"nav-blog\",iconClass:\"icon-nav-blog\",name:\"newsroom\",labelTranslationKey:\"Label.Newsroom\",blankTarget:!0},shop:{isModal:!0,idSelector:\"nav-shop\",iconClass:\"icon-nav-shop\",name:\"shop\",labelTranslationKey:\"Label.OfficialStore\"},giftcards:{url:(0,§.getAbsoluteUrl)(\"/giftcards-us\"),idSelector:\"nav-giftcards\",iconClass:\"icon-nav-giftcards\",name:\"giftcards\",labelTranslationKey:\"Label.GiftCards\"}");

    static readonly System.Text.RegularExpressions.Regex[] NavNodes =
    {
        Minified("(0,§.jsx)(§,{path:new URL(\"https://blog.roblox.com\"),isCurrentPath:!1,icon:\"icon-regular-fountain-pen-nib\",text:§(\"Label.Newsroom\")}),(0,§.jsx)(§,{}),"),
        Minified("(0,§.jsx)(§,{path:\"/giftcards-us\",isCurrentPath:/^\\/([a-z]{2}\\/)?giftcards-us(\\/|$)/.test(§),icon:\"icon-regular-gift-card\",text:§(\"Label.GiftCards\")}),"),
    };

    static readonly System.Text.RegularExpressions.Regex[] MenuItems =
    {
        Minified("quickLogin:{url:(0,§.getAbsoluteUrl)(\"/home\"),label:\"Label.sQuickLogin\",namespace:\"Common.AlertsAndOptions\"},"),
        Minified("safetySupport:{url:(0,§.getAbsoluteUrl)(\"/help-safety\"),label:\"Label.HelpAndSafety\",namespace:\"CommonUI.Features\"},"),
    };

    static readonly System.Text.RegularExpressions.Regex FooterList = new(
        "(?s)([QJ])=\\[\\{name:\"about\".*?\\{name:\"sitemap\"[^\\]]*\\]", System.Text.RegularExpressions.RegexOptions.Compiled);
    static readonly System.Text.RegularExpressions.Regex Privacy = new(
        "\\{name:\"your-privacy-choices\".*?\\}", System.Text.RegularExpressions.RegexOptions.Compiled | System.Text.RegularExpressions.RegexOptions.Singleline);

    const string RedeemLink = "{name:\"redeem\",path:\"/redeem\",label:\"Redeem\",target:\"_self\"},";
    static string FooterExtras => TestSites.Current ? RedeemLink : "{name:\"discord\",path:\"https://discord.gg/M2nr4J5VtQ\",label:\"Discord\",external:!0}," + RedeemLink;

    static bool Keep(string to) => !TestSites.Current || !to.Contains("Discord", StringComparison.Ordinal);


                                                                                                                                      
                                                                                                                                             
    static readonly (string From, string To)[] TwoStep =
    {
        ("return null!==r&&r.IsEmailOnFile&&r.IsEmailVerified}", "return null!==r&&(!!r.IsDiscordLinked||r.IsEmailOnFile&&r.IsEmailVerified)}"),
        ("\"Label.EmailTwoStepVerificationCodes\":\"Email (Secure)\"", "\"Label.EmailTwoStepVerificationCodes\":\"Discord (Secure)\""),
        ("\"Heading.Email\":\"Email (Secure)\"", "\"Heading.Email\":\"Discord (Secure)\""),
        ("\"Label.TwoStepVerificationEmail\":\"Receive unique security codes at your specified email.\"", "\"Label.TwoStepVerificationEmail\":\"Receive unique security codes in your Discord direct messages.\""),
        ("\"Label.TwoStepPrerequisite\":\"Receive unique security codes at your specified email.\"", "\"Label.TwoStepPrerequisite\":\"Receive unique security codes in your Discord direct messages.\""),
        ("\"Description.TwoStepVerificationSecondary\":\"Receive unique security codes at your specified email.\"", "\"Description.TwoStepVerificationSecondary\":\"Receive unique security codes in your Discord direct messages.\""),
        ("\"Description.TwoStepverificationSecondaryEnabled\":\"Receive unique security codes at {email}.\"", "\"Description.TwoStepverificationSecondaryEnabled\":\"Receive unique security codes in your Discord direct messages.\""),
        ("\"Label.EmailTwoStepVerificationCodesToggledOn\":\"Your Account is Protected via Email Verification\"", "\"Label.EmailTwoStepVerificationCodesToggledOn\":\"Your Account is Protected via Discord Verification\""),
        ("\"Label.Dialog.EmailRequired\":\"Email Required\"", "\"Label.Dialog.EmailRequired\":\"Discord Required\""),
        ("\"Description.Dialog.MissingEmailTwoStepVerification\":\"You must provide and verify your email before you can enable 2 Step Verification.\"", "\"Description.Dialog.MissingEmailTwoStepVerification\":\"You must link your Discord account (Settings > Connections) before you can enable 2 Step Verification.\""),
        ("\"Description.Dialog.UnverifiedEmailTwoStepVerification\":\"You must verify your email before you can enable 2 Step Verification.\"", "\"Description.Dialog.UnverifiedEmailTwoStepVerification\":\"You must link your Discord account (Settings > Connections) before you can enable 2 Step Verification.\""),
        ("i=rh(r6(function(e){return yc.test(e)})(e),oe(function(){return{parsedContactMethod:e,contactMethodType:l$.Email}}))",
         "i=rh(r6(function(e){return/\\S/.test(e)})(e),oe(function(){return{parsedContactMethod:e.trim().replace(/^@/,\"\"),contactMethodType:l$.Email}}))"),
        ("\"Label.EnterEmailCode\":\"Enter the code we just sent you via email.\"", "\"Label.EnterEmailCode\":\"Enter the code we just sent you in a Discord direct message.\""),
        ("\"Label.EnterEmailCodeSanitizedEmail\":\"We want to make sure it's you. Enter the code we sent to your email:{lineBreak}{emailSanitized}.\"", "\"Label.EnterEmailCodeSanitizedEmail\":\"We want to make sure it's you. Enter the code we sent to your Discord:{lineBreak}{emailSanitized}.\""),
        ("\"Label.EnterEmailCodeSanitizedEmailU13\":\"We want to make sure it's you. Enter the code we sent to your parental recovery email:{lineBreak}{emailSanitized}.\"", "\"Label.EnterEmailCodeSanitizedEmailU13\":\"We want to make sure it's you. Enter the code we sent to your Discord:{lineBreak}{emailSanitized}.\""),
        ("\"Label.EmailMediaType\":\"Email\"", "\"Label.EmailMediaType\":\"Discord\""),
        ("\"Label.RobloxSupport\":\"Roblox Support\"", "\"Label.RobloxSupport\":\"Ronovi Support\""),
        ("Don't share your security codes with anyone. Roblox will never ask you for your codes.", "Don't share your security codes with anyone. Ronovi will never ask you for your codes."),
        ("Don't share your backup codes with anyone. Roblox will never ask you for your codes.", "Don't share your backup codes with anyone. Ronovi will never ask you for your codes."),
        ("href=\"'.concat(\"https://www.roblox.com/info/2sv\",'\"", "href=\"'.concat(\"https://discord.gg/M2nr4J5VtQ\",'\""),
    };

    static readonly (string Namespace, (string Key, string Value)[] Strings)[] LangOverrides =
    [
        ("Authentication.Login",
        [
            ("Label.UsernameEmailPhone", "Username"),
            ("Label.UsernameEmail", "Username"),
            ("Label.UsernamePhone", "Username"),
        ]),
        ("Authentication.AccountRecovery",
        [
            ("Heading.RecoverAccount", "Recover your Ronovi account"),
            ("Heading.RobloxAccountRecovery", "Ronovi account recovery"),
            ("Label.UsernameEmailPhone", "Username/Discord"),
            ("Label.UsernameEmail", "Username/Discord"),
            ("Label.EnterYourUsernameEmailPhone", "Enter your username or Discord username"),
            ("Label.EmailPhone", "Discord username"),
            ("LabelEmail", "Discord"),
            ("Description.EnterEmail", "Enter your Discord username to recover your Ronovi account"),
            ("Description.EnterContactMethodAssociatedWithYourAccount", "Enter the Discord username linked to your account. We'll send the code to your Discord direct messages."),
            ("Description.SendCodeContactMethodConfirmation", "We'll send a 6-digit verification code to your Discord direct messages if that Discord is linked to a Ronovi account."),
            ("Description.EmailCodeSent", "If a Ronovi account is linked to this Discord, you'll receive a verification code. Check your Discord direct messages and message requests."),
            ("Description.EmailCodeSentForUser", "We just sent a 6-digit verification code to the Discord you provided, if it's linked to your account. Check your direct messages and message requests."),
            ("Message.Error.InvalidEmailOrPhone", "Invalid Discord username."),
            ("Message.Error.InvalidEmailOrPhoneOrRecoveryAccount", "Invalid Discord username."),
            ("Message.Error.InvalidEmail", "Invalid Discord username."),
            ("Description.TrustedLocationResetPassword", "Hi {username}, you're accessing your account from a trusted location. Reset your password now to regain access to your Ronovi account."),
            ("Heading.PasskeyUpsellModalSubtitle", "Add a Discord login before resetting your password for a quick and secure sign-in."),
        ]),
        ("Authentication.ResetPassword",
        [
            ("Heading.RecoverRobloxAccount", "Recover your Ronovi account"),
            ("Description.EmailToRecoverAccount", "Enter your Discord username to recover your Ronovi account"),
            ("MessageForgotPasswordSuccess", "Check your Discord direct messages for login instructions"),
            ("Message.EnterCodeSentToEmail", "Enter the code we just sent to your Discord."),
            ("MessageNoAccountsLinkedToEmail", "There are no accounts linked to this Discord"),
            ("MessageAccountDoesNotHaveAnEmail", "There is no Discord linked to this account"),
            ("MessageAccountNotFoundByEmail", "No account found. Please use a different Discord username."),
            ("Placeholder.Email", "Discord username"),
            ("Label.InvalidEmail", "Invalid Discord username"),
        ]),
        ("Feature.Profile",
        [
            ("Heading.ProfileFrame", "Profile decorations"),
            ("Description.ProfileFrameUpsell", "Stand out with an avatar frame, a nameplate and a profile effect."),
            ("Label.ProfileFramesUnlockBanner", "Unlock decorations with Boost Plus"),
        ]),
        ("Feature.Avatar",
        [
            ("Label.ProfileFramesUnlockBanner", "Unlock decorations with Boost Plus"),
        ]),
        ("Feature.VerificationUpsell",
        [
            ("Heading.CompleteSetupOnLogout", "Link Discord Before Log Out"),
            ("Heading.PleaseAddEmail", "Link Discord"),
            ("Description.AddEmailTextStrongMessaging", "Finish setting up your account by linking your Discord. It's how you recover your account, and where your sign-in codes are sent. By skipping this step, you are accepting that you may lose access to any game progress, items, and Robux."),
            ("Description.AddEmailTextStrongMessagingU13", "Finish setting up your account by linking your Discord. It's how you recover your account, and where your sign-in codes are sent. By skipping this step, you are accepting that you may lose access to any game progress, items, and Robux."),
            ("Description.AddEmailTextOver13", "To continue with your purchase, please link your Discord."),
            ("Description.AddEmailTextUnder13", "To continue with your purchase, please link your Discord."),
            ("Action.FinishSetup", "Link Discord"),
            ("Action.AddEmailAddress", "Link Discord"),
            ("Label.EmailInputPlaceholderOver13", "Discord"),
        ]),
    ];

    static string ApplyLangOverrides(string text)
    {
        foreach (var (ns, strings) in LangOverrides)
        {
            var at = text.IndexOf("LangDynamic[\"" + ns + "\"]", StringComparison.Ordinal);
            if (at < 0) at = text.IndexOf("Roblox.Lang['" + ns + "']", StringComparison.Ordinal);
            if (at < 0) continue;
            foreach (var (key, value) in strings)
            {
                if (!Keep(value)) continue;
                var start = text.IndexOf("\"" + key + "\":\"", at, StringComparison.Ordinal);
                if (start < 0) start = text.IndexOf("\"" + key + "\":\"", StringComparison.Ordinal);
                if (start < 0) continue;
                var from = start + key.Length + 4;
                var end = from;
                while (end < text.Length && text[end] != '"') end += text[end] == '\\' ? 2 : 1;
                text = text[..from] + System.Text.Json.JsonEncodedText.Encode(value, System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping) + text[end..];
            }
        }
        return text;
    }

    const string FooterCss = "\n.container-footer ul{justify-content:center !important;}\n";

    public static string Apply(string text, string contentType)
    {
        if (text.Length < 200) return text;
        if (contentType.StartsWith("text/css", StringComparison.OrdinalIgnoreCase))
            return text.Contains("container-footer") && !text.Contains(".container-footer ul{justify-content:center") ? text + FooterCss : text;

        if (text.Contains("[\"sitetest1\",\"sitetest2\",\"sitetest3\"]")) text = text.Replace("[\"sitetest1\",\"sitetest2\",\"sitetest3\"]", "[]");
        if (text.Contains("-1===window.location.hostname.indexOf(\"test\")")) text = text.Replace("-1===window.location.hostname.indexOf(\"test\")", "!0");

                                                   
        if (text.Contains("{name:\"your-privacy-choices\""))
            text = FooterList.Replace(text, m =>
            {
                var p = Privacy.Match(m.Value);
                return p.Success ? m.Groups[1].Value + "=[" + FooterExtras + p.Value + "]" : m.Value;
            });
                                                                                         
        if (!text.Contains("{name:\"discord\"") && !text.Contains("{name:\"redeem\"") && text.Contains("labelTranslationKey:\"Label.YourPrivacyChoices\""))
            text = System.Text.RegularExpressions.Regex.Replace(text, "([QJ])=\\[(\\{name:\"your-privacy-choices\")", m => m.Groups[1].Value + "=[" + FooterExtras + m.Groups[2].Value);
                                                                                                
        if (text.Contains("{name:\"discord\"") || text.Contains("{name:\"redeem\""))
            text = text.Replace("children:[r(e.labelTranslationKey),e.postfixIcon?", "children:[e.label||r(e.labelTranslationKey),e.postfixIcon?")
                .Replace("href:ea.urlService.getUrlWithLocale(e.path,n.getRobloxLocale())", "href:e.external?e.path:ea.urlService.getUrlWithLocale(e.path,n.getRobloxLocale())")
                .Replace("target:\"_blank\",rel:\"noreferrer\",onClick:function(t){var r;return r=e.name", "target:e.target||\"_blank\",rel:\"noreferrer\",onClick:function(t){var r;return r=e.name");
                                                           
        if (text.Contains("Label.OfficialStore")) text = NavBlock.Replace(text, "");
        if (text.Contains("Label.Newsroom") || text.Contains("Label.GiftCards"))
            foreach (var n in NavNodes) text = n.Replace(text, "");

        if (text.Contains("Label.sQuickLogin") && text.Contains("settingsUrl:"))
            foreach (var i in MenuItems) text = i.Replace(text, "");
                             
        if (text.Contains("\"Title.NoGpcDetected\""))
        {
            text = text.Replace("\"Title.NoGpcDetected\":\"No opt out signal currently detected\"", "\"Title.NoGpcDetected\":\"Ronovi doesn't use your data\"");
            text = text.Replace("\"Body.GpcMissingSettingIneligible\":\"You can use the Global Privacy Control (GPC) to opt-out of the sale and sharing of your personal information from your browser. No GPC signal is currently detected.{lineBreak}{lineBreak}{aTagStart}Learn more{aTagEnd} about Ronovi ads preferences.\"",
                "\"Body.GpcMissingSettingIneligible\":\"We don't sell or share your personal information and we don't use it for advertising, so there is nothing to opt out of.{lineBreak}{lineBreak}No action is needed.\"");
        }
        foreach (var (from, to) in TwoStep) if (Keep(to) && text.Contains(from)) text = text.Replace(from, to);
        if (text.Contains("LangDynamic[") || text.Contains("Roblox.Lang['")) text = ApplyLangOverrides(text);
        if (!TestSites.Current && (text.Contains("\"Heading.TiredOfPasswordsUpsell\"") || text.Contains("Passkey") || text.Contains("\"Label.Email\"")))
        {
            foreach (var (from, to) in DiscordLogin) if (text.Contains(from)) text = text.Replace(from, to);
            text = PasskeyString.Replace(text, m => "\"" + m.Groups[1].Value + "\":\"" + m.Groups[2].Value
                .Replace("Passkeys", "Discord Logins").Replace("passkeys", "Discord logins").Replace("Passkey", "Discord Login").Replace("passkey", "Discord login") + "\"");
        }
        return text;
    }

    static readonly System.Text.RegularExpressions.Regex PasskeyString = new(
        "\"((?:[A-Za-z]+\\.)*[A-Za-z]*(?:Passkey|Fido)[A-Za-z.]*)\":\"((?:[^\"\\\\]|\\\\.)*)\"", System.Text.RegularExpressions.RegexOptions.Compiled);

    static readonly (string From, string To)[] DiscordLogin =
    {
        ("\"Description.PasskeysUpsellDescription\":\"Log in with your fingerprint, face ID, or screen lock.\"", "\"Description.PasskeysUpsellDescription\":\"Log in with a code sent to your Discord direct messages.\""),
        ("\"Description.PasskeysSecurityWarning\":\"Passkeys are the most secure and easy way to log in to your Roblox account. For security, only set up passkeys on your personal devices.\"",
         "\"Description.PasskeysSecurityWarning\":\"Discord logins let you sign in with a code the Ronovi bot sends to your Discord direct messages. Only add one if you control the linked Discord account.\""),
        ("\"Description.PasskeyMayStillAppear\":\"Until you remove this passkey from your browser, device, or password manager, you may still see it as an sign-in option.\"",
         "\"Description.PasskeyMayStillAppear\":\"You can add a Discord login again at any time from Account info.\""),
        ("\"Description.CheckingPasskeyCompatibility\":\"Checking device compatibility for passkeys...\"", "\"Description.CheckingPasskeyCompatibility\":\"Checking your Discord link...\""),
        ("\"Response.PasskeyAlreadyCreated\":\"A passkey has already been created on this device.\"", "\"Response.PasskeyAlreadyCreated\":\"A Discord login has already been added.\""),
        ("\"Label.Email\":\"Email\"", "\"Label.Email\":\"Discord\""),
        ("\"Label.Email\":\"Email:\"", "\"Label.Email\":\"Discord:\""),
        ("\"Label.Email\":\"Email Address:\"", "\"Label.Email\":\"Discord:\""),
        ("\"Label.AddEmail\":\"Add Email\"", "\"Label.AddEmail\":\"Add Discord\""),
        ("\"Description.HoverText.UpdateEmail\":\"Update Email\"", "\"Description.HoverText.UpdateEmail\":\"Update Discord\""),
        ("\"Heading.Dialog.VerifiedEmailRequired\":\"Verified Email Required\"", "\"Heading.Dialog.VerifiedEmailRequired\":\"Discord Required\""),
        ("\"Label.Dialog.VerifiedEmail\":\"Verified email:\"", "\"Label.Dialog.VerifiedEmail\":\"Linked Discord:\""),
        ("\"Description.Dialog.EmailProvideAndVerifyWarning\":\"You must provide and verify your email before you can change your username.\"", "\"Description.Dialog.EmailProvideAndVerifyWarning\":\"You must link your Discord account before you can change your username.\""),
        ("\"Description.Dialog.EmailVerifyWarning\":\"You must verify your email before you can change your username.\"", "\"Description.Dialog.EmailVerifyWarning\":\"You must link your Discord account before you can change your username.\""),
        ("\"Description.Dialog.MissingEmailUsername\":\"You must provide and verify your email before you can change your username.\"", "\"Description.Dialog.MissingEmailUsername\":\"You must link your Discord account before you can change your username.\""),
        ("\"Description.Dialog.UnverifiedEmailUsername\":\"You must verify your email before you can change your username.\"", "\"Description.Dialog.UnverifiedEmailUsername\":\"You must link your Discord account before you can change your username.\""),
        ("\"Description.Dialog.MissingEmailAccountPin\":\"You must provide and verify your email before you can add a PIN.\"", "\"Description.Dialog.MissingEmailAccountPin\":\"You must link your Discord account before you can add a PIN.\""),
        ("\"Description.Dialog.UnverifiedEmailAccountPin\":\"You must verify your email before you can add a PIN.\"", "\"Description.Dialog.UnverifiedEmailAccountPin\":\"You must link your Discord account before you can add a PIN.\""),
        ("\"Description.Dialog.MissingEmailAccountPinDelete\":\"You must provide and verify your email before you can delete your PIN.\"", "\"Description.Dialog.MissingEmailAccountPinDelete\":\"You must link your Discord account before you can delete your PIN.\""),
        ("\"Description.Dialog.UnverifiedEmailAccountPinDelete\":\"You must verify your email before you can delete your PIN.\"", "\"Description.Dialog.UnverifiedEmailAccountPinDelete\":\"You must link your Discord account before you can delete your PIN.\""),
    };
}
