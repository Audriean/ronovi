using System.Text;
using System.Text.RegularExpressions;

namespace Rbx.Api.Site;





public static partial class SiteRewrite
{
    [GeneratedRegex(@"(?:https?:)?\\?/\\?/(?:en\.)?help\.roblox\.com(?![a-z0-9.-])(?:\\?/hc(?![a-z0-9-]))?(?:\\?/)?", RegexOptions.IgnoreCase)]
    private static partial Regex HelpCenter();

    [GeneratedRegex(@"(?:https?:)?(?<s>\\?/\\?/)(?:(?<h>[a-z0-9-]+)\.)?roblox\.com(?![a-z0-9.-])", RegexOptions.IgnoreCase)]
    private static partial Regex ApiHost();

    [GeneratedRegex(@"(?:https?:)?(?<s>\\?/\\?/)(?<h>js|css|static|images)\.rbxcdn\.com", RegexOptions.IgnoreCase)]
    private static partial Regex CdnHost();

    [GeneratedRegex(@"(?:https?:)?(?<s>\\?/\\?/)(?<h>www-assets|cms-media)\.roblox\.com", RegexOptions.IgnoreCase)]
    private static partial Regex RobloxStaticHost();

    
    [GeneratedRegex(@"(?<q>[""'])https?://(?<h>[a-z0-9-]+)\.\k<q>\.concat\((?<v>[A-Za-z_$][\w$]*(?:\(\))?(?:\.[A-Za-z_$][\w$]*)*)(?=[,)])", RegexOptions.IgnoreCase)]
    private static partial Regex ConcatHost();

    
    
    [GeneratedRegex(@"(?<q>[""'])https?://(?<h>[a-z0-9-]+)\.\k<q>\+(?<v>\([A-Za-z_$][\w$]*=[A-Za-z_$][\w$.]*\)|[A-Za-z_$][\w$.]*)", RegexOptions.IgnoreCase)]
    private static partial Regex PlusHost();

    
    [GeneratedRegex(@"(?:https?:)?(?<s>\\?/\\?/)apis\.rbxcdn\.com", RegexOptions.IgnoreCase)]
    private static partial Regex ApisCdnHost();

    [GeneratedRegex(@"new URL\((""""\.concat\(this\.baseUrl,""/e\.png""\))\)")]
    private static partial Regex EventStreamUrl();

    [GeneratedRegex(@"(\b(?:eF|em\(eF)|\b[A-Za-z$]{1,3})\(new URL\(e\)\)")]
    private static partial Regex CoreLibNewUrl();

    [GeneratedRegex(@"if\(!(?<a>[A-Za-z$]{1,3})\.some\(function\((?<t>[A-Za-z$]{1,3})\)\{return \k<t>\.startsWith\(""\.""\)\?(?<u>[A-Za-z$]{1,3})\.hostname")]
    private static partial Regex CoreLibAllowlist();

    [GeneratedRegex(@"!(?<f>[A-Za-z$]{1,3})\((?<r>[A-Za-z$]{1,3}),(?<u>[A-Za-z$]{1,3})\.protocol\)\)return (?<y>[A-Za-z$]{1,3})\(\{code:""ForbiddenScheme""")]
    private static partial Regex CoreLibScheme();

    [GeneratedRegex(@"(?<pre>\{key:""withPath"",value:function\((?<e>[A-Za-z$]{1,3})\)\{var (?<n>[A-Za-z$]{1,3})=[A-Za-z$]{1,3}\(this\.url\);return )\k<n>\.pathname=\k<e>,")]
    private static partial Regex CoreLibWithPath();

                                                                                                                        
                                                                                                                                          
    public static string LatePatches(string s)
    {
        s = CoreLibDowncastUrl().Replace(s, "(0,${n}.downcast)(new URL(${r},window.location.href))");
        s = CoreLibAllowlistArrow().Replace(s, "if(${u}.hostname!==window.location.hostname&&!${a}.some(${t}=>${t}.startsWith(\".\")?${u}.hostname");
        s = s.Replace("New on Roblox", "New on Ronovi").Replace("Roblox Plus", "Ronovi Plus");
        s = s.Replace("Redeem Roblox", "Redeem Ronovi").Replace("Roblox Gift Card", "Ronovi Gift Card").Replace("Roblox Card", "Ronovi Card")
             .Replace("Roblox cards", "Ronovi cards").Replace("Roblox Codes", "Ronovi Codes");
        s = s.Replace(" Roblox Corporation. Roblox, the Roblox logo and Powering Imagination are among our registered and unregistered trademarks in the U.S. and other countries.",
                      " Ronovi LLC. Not affiliated with, endorsed by or connected to Roblox Corporation.");
        s = s.Replace(" Roblox Corporation. All rights reserved.", " Ronovi LLC. Not affiliated with Roblox Corporation.");
        return s;
    }

    [GeneratedRegex(@"\(0,(?<n>[A-Za-z$]{1,3})\.downcast\)\(new URL\((?<r>[A-Za-z$]{1,3})\)\)")]
    private static partial Regex CoreLibDowncastUrl();

    [GeneratedRegex(@"if\(!(?<a>[A-Za-z$]{1,3})\.some\((?<t>[A-Za-z$]{1,3})=>\k<t>\.startsWith\(""\.""\)\?(?<u>[A-Za-z$]{1,3})\.hostname")]
    private static partial Regex CoreLibAllowlistArrow();

    [GeneratedRegex(@"(?:https?:)?//[a-z0-9]+\.ingest(?:\.[a-z]+)?\.sentry\.io", RegexOptions.IgnoreCase)]
    private static partial Regex Sentry();

    
    [GeneratedRegex(@"""https://[0-9a-f]{16,}@(?:[a-z0-9]+\.ingest(?:\.[a-z]+)?\.sentry\.io|sentry[a-z0-9.-]*\.(?:rbxinfra|rbx)\.com)/\d+""", RegexOptions.IgnoreCase)]
    private static partial Regex SentryDsn();

    [GeneratedRegex(@"(?:https?:)?//c\.ns1p\.net", RegexOptions.IgnoreCase)]
    private static partial Regex Ns1p();

    
    
    [GeneratedRegex(@"""https://t""\.concat\(\([A-Za-z_$][\w$]*%8\)\.toString\(\),""\.rbxcdn\.com/""\)")]
    private static partial Regex Thumbnails3dHost();

    
                                                                                                                                 
    [GeneratedRegex(@"""https://""\.concat\(([A-Za-z_$][\w$]*),""\.""\)\.concat\(Roblox\.EnvironmentUrls\.domain\)")]
    private static partial Regex RuntimeServiceHost();

    [GeneratedRegex(@"<script\b[^>]*\bsrc=""[^""]*px-cloud\.net[^""]*""[^>]*>\s*</script>", RegexOptions.IgnoreCase)]
    private static partial Regex BotSensor();

    [GeneratedRegex(@"<script\b[^>]*>(?:(?!</script>).)*__nspid(?:(?!</script>).)*</script>|<script\b[^>]*\bsrc=['""][^'""]*googletagmanager\.com/[^'""]*['""][^>]*>\s*</script>", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex Beacons();

    [GeneratedRegex(@"(?:https?:)?//cdn\.foundation\.roblox\.com/current/fonts/(?:[a-z0-9-]+/)?", RegexOptions.IgnoreCase)]
    private static partial Regex FontHost();

    [GeneratedRegex(@"return""https://create\.""\.concat\([\w$]+\.includes\([\w$]+\)\?""roblox\.com"":[\w$]+,""/""\)")]
    private static partial Regex CreateLink();


    static readonly string[] DeferredCss = { "SearchLandingPage", "ItemPurchaseUpsell", "ItemPurchase", "Challenge", "CaptchaCore",
        "EmailVerifyCodeModal", "VerificationUpsell", "AccountSwitcher", "IdVerification", "AccessManagementUpsellV2",
        "AccessManagementUpsell", "GameLaunch", "SendrNotificationStream", "UserAgreementsChecker", "PromptsOrchestrator",
        "AccountSecurityPrompt", "HomePageUpsellCard", "CookieBannerV3" };

    static string DeferCss(string html) => Regex.Replace(html, "<link\\b[^>]*>", m =>
    {
        var tag = m.Value;
        if (!tag.Contains("stylesheet", StringComparison.OrdinalIgnoreCase)) return tag;
        if (tag.Contains("media=", StringComparison.OrdinalIgnoreCase)) return tag;
        var href = Regex.Match(tag, "href=\"([^\"]+)\"").Groups[1].Value;
        if (!DeferredCss.Any(n => href.Contains("-" + n + ".css", StringComparison.Ordinal))) return tag;
        var selfClosing = tag.EndsWith("/>", StringComparison.Ordinal);
        var head = tag[..^2].TrimEnd();
        return head + " media=\"print\" onload=\"this.media='all'\"" + (selfClosing ? "/>" : ">");
    });

    public static string Text(string s)
    {
        s = HelpCenter().Replace(s, "/help/");
                                                                                
                                                                                 
        s = s.Replace("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1NiIgaGVpZ2h0PSI1NiIgZmlsbD0ibm9uZSIgdmlld0JveD0iMCAwIDU2IDU2Ij48cGF0aCBmaWxsPSIjMzkzYjNkIiBkPSJNMTEuNjc2IDAgMCA0NC4xNjYgNDMuNTc3IDU2bDExLjY3Ni00NC4xNjZ6bTIwLjQwOSAzNS44MjctMTIuMTc3LTMuMzA4IDMuMjY0LTEyLjM0MiAxMi4xODIgMy4zMDh6Ii8+PC9zdmc+", "/brand/system-mark-black.png");
        s = s.Replace("data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI1NiIgaGVpZ2h0PSI1NiIgZmlsbD0ibm9uZSIgdmlld0JveD0iMCAwIDU2IDU2Ij48cGF0aCBmaWxsPSIjZmZmIiBkPSJNMTEuNjc2IDAgMCA0NC4xNjYgNDMuNTc3IDU2bDExLjY3Ni00NC4xNjZ6bTIwLjQwOSAzNS44MjctMTIuMTc3LTMuMzA4IDMuMjY0LTEyLjM0MiAxMi4xODIgMy4zMDh6Ii8+PC9zdmc+", "/brand/system-mark-white.png");
        s = s.Replace("I=_>0?\"Plus \".concat(String(_)):\"Roblox Plus\"", "I=_===2000?\"Boost Plus\":\"Ronovi Plus\"");
        s = s.Replace("p=a>0?E6:E5", "p=a===2000?[E5[0],E6[1]]:[E6[1]]");
        s = s.Replace("L=A?p(\"Action.TryItForFree\"):p(\"Action.PricePerMonth\",{price:k,periodType:Sr(a.periodType)})", "L=\"Claim monthly reward\"");
        s = s.Replace("New on Roblox", "New on Ronovi");
        s = BotSensor().Replace(s, "");
        s = Beacons().Replace(s, "");
        s = FontHost().Replace(s, "/brand/fonts/");
                                                                                                                         
        s = s.Replace(" Roblox Corporation. Roblox, the Roblox logo and Powering Imagination are among our registered and unregistered trademarks in the U.S. and other countries.",
                      " Ronovi LLC. Not affiliated with, endorsed by or connected to Roblox Corporation.");
        s = s.Replace(" Roblox Corporation. All rights reserved.", " Ronovi LLC. Not affiliated with Roblox Corporation.");
        s = s.Replace("Roblox Plus", "Ronovi Plus");
        s = s.Replace("Redeem Roblox", "Redeem Ronovi").Replace("Roblox Gift Card", "Ronovi Gift Card").Replace("Roblox Card", "Ronovi Card")
             .Replace("Roblox cards", "Ronovi cards").Replace("Roblox Codes", "Ronovi Codes");
        s = CreateLink().Replace(s, "return\"/creator-hub\""); 
        s = RuntimeServiceHost().Replace(s, "\"/_h/\".concat($1)");
                                                                                             
        s = s.Replace("i=new URL(r);return\"POST\"!==n.method&&\"PATCH\"!==n.method", "i=new URL(r,location.href);return\"POST\"!==n.method&&\"PATCH\"!==n.method");
        
        s = s.Replace("\"roblox-player\"", "\"ryzonx-player\"");
        s = Ns1p().Replace(s, "/_h/ns1p"); 
        s = SentryDsn().Replace(s, "\"\""); 
        
        
        s = s.Replace("shouldShowUpsell:!c,isOutOfTrades", "shouldShowUpsell:!1,isOutOfTrades");
        s = Sentry().Replace(s, "/_h/sentry");
        s = ConcatHost().Replace(s, m => $"{m.Groups["q"].Value}{HostPath(m.Groups["h"].Value)}{m.Groups["q"].Value}.concat(\"\"");
        s = PlusHost().Replace(s, m => $"{m.Groups["q"].Value}{HostPath(m.Groups["h"].Value)}{m.Groups["q"].Value}+(({m.Groups["v"].Value}),\"\")");
        
        s = s.Replace("location.protocol+\"//\"+window.location.hostname", "location.protocol+\"//\"+window.location.host");
        s = s.Replace(".concat(window.location.protocol,\"//\").concat(window.location.hostname)", ".concat(window.location.protocol,\"//\").concat(window.location.host)");
        
        s = s.Replace(":\"People You May Know\"", ":\"People You Should Add\"");
        
        
        
        s = Thumbnails3dHost().Replace(s, "\"/thumbs/3d/\"");
        
        s = EventStreamUrl().Replace(s, "new URL($1,window.location.href)");
        
        
        s = CoreLibNewUrl().Replace(s, "$1(new URL(e,window.location.href))");
        
        
        s = s.Replace("{key:\"new\",value:function(e,n){return e.port=\"\",new t(e,n)}",
                      "{key:\"new\",value:function(e,n){return e.hostname!==window.location.hostname&&(e.port=\"\"),new t(e,n)}");
        s = CoreLibWithPath().Replace(s, m => $"{m.Groups["pre"].Value}{m.Groups["n"].Value}.pathname=((/^\\/_h\\/[^/]+/.exec({m.Groups["n"].Value}.pathname)||[\"\"])[0])+{m.Groups["e"].Value},");
        s = CoreLibScheme().Replace(s, "!(${u}.protocol===window.location.protocol||${f}(${r},${u}.protocol)))return ${y}({code:\"ForbiddenScheme\"");
        s = LatePatches(s);
        s = CoreLibAllowlist().Replace(s, "if(${u}.hostname!==window.location.hostname&&!${a}.some(function(${t}){return ${t}.startsWith(\".\")?${u}.hostname");
        s = ApisCdnHost().Replace(s, m => Prefix(m, "/_h/apis"));
        s = CdnHost().Replace(s, m => Prefix(m, "/cdn/" + m.Groups["h"].Value.ToLowerInvariant()));
        s = RobloxStaticHost().Replace(s, m => Prefix(m, "/cdn/" + m.Groups["h"].Value.ToLowerInvariant())); 
        
        
        return ApiHost().Replace(s, m =>
        {
            if (!m.Groups["h"].Success || m.Groups["h"].Value.Equals("www", StringComparison.OrdinalIgnoreCase)) return "";
            var h = m.Groups["h"].Value.ToLowerInvariant();
            return ExternalSites.Contains(h) ? m.Value : Prefix(m, "/_h/" + h); 
        });
    }

    
    
    
    
    public static readonly string Stamp = DateTime.UtcNow.ToString("yyMMddHHmmss");
    [GeneratedRegex(@"([""']/cdn/(?:js|css)/[^""'?#]+)(?:\?v=[^""']*)?(?=[""'])")]
    private static partial Regex CdnReference();

    
    [GeneratedRegex(@"(?<=<title>)[^<]*(?=</title>)", RegexOptions.IgnoreCase)]
    private static partial Regex TitleTag();

    [GeneratedRegex(@"href=""[^""]*\.ico""", RegexOptions.IgnoreCase)]
    private static partial Regex IconHref();

    [GeneratedRegex(@"(<link\b[^>]*rel=""apple-touch-icon""[^>]*href="")[^""]*(""|$)", RegexOptions.IgnoreCase)]
    private static partial Regex AppleIcon();

    [GeneratedRegex(@"<meta\b[^>]*show-unchecked-badge[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex UncheckedBadge();

    static string NoUncheckedBadge(string html) => UncheckedBadge().Replace(html,
        m => Regex.Replace(m.Value, @"data-show=([""'])True\1", "data-show=$1False$1", RegexOptions.IgnoreCase));

    [GeneratedRegex(@"<meta\s+name=""event-data""[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex EventData();

    public static string Html(string s)
    {
        s = NoUncheckedBadge(EventData().Replace(CdnReference().Replace(Text(s), "$1?v=" + Stamp), ""));
        s = Retitle(s);
        s = Rebrand(s);
        s = IconHref().Replace(s, "href=\"/brand/favicon.png\"");
        s = AppleIcon().Replace(s, "$1/brand/app-icon.png$2");
        if (s.Contains("</head>") && !s.Contains("/brand/brand.css"))
            s = s.Replace("</head>", "<link rel=\"stylesheet\" href=\"/brand/brand.css?v=" + Stamp + "\"></head>");
        if (!s.Contains("ryzon-firstpaint"))
        {
            s = Regex.Replace(s, "(<head[^>]*>)", "$1<style id=\"ryzon-firstpaint\">html{visibility:hidden}</style><noscript><style>html{visibility:visible!important}</style></noscript>", RegexOptions.IgnoreCase);
            if (!s.Contains("ryzon-firstpaint")) s = "<style id=\"ryzon-firstpaint\">html{visibility:hidden}</style>" + s;
        }
        if (s.Contains("</body>") && !s.Contains("data-ryzon-brand"))
            s = s.Replace("</body>", RebrandScript + "</body>");
        return DeferCss(s);
    }

    const string RebrandScript = """
<script data-ryzon-brand>
(function(){
  var r=function(t){return String(t).replace(/\b(?:to|with|of|from) Roblox Corporation|Roblox Corporation/g,function(m){return m.indexOf('Roblox')===0?'Ronovi':m}).replace(/Roblox(?! Corporation)/g,'Ronovi').replace(/ROBLOX/g,'RONOVI')};
  var KEEP='[data-ryzon-keep],.ryzon-gate,[class*="game-card-name"],[class*="game-tile"],[class*="game-card"],[class*="item-card"],[class*="game-name"],[class*="item-card-name"],[class*="item-name"],[class*="text-name"],[class*="display-name"],[class*="user-name"],[class*="username"],[class*="profile-name"],[class*="description"],[class*="group-name"],[class*="chat"],[class*="message"],[class*="game-title"],[class*="place-name"],.game-details-page-container h1,.item-details-name-row h1,.profile-header-names,.text-overflow.font-header-2,input,textarea';
  var rt=function(t){t=String(t);var i=Math.max(t.lastIndexOf(' - '),t.lastIndexOf(' | '));return i<0?r(t):t.slice(0,i)+r(t.slice(i))};
  var keep=function(e){try{return !!(e&&e.closest&&e.closest(KEEP))}catch(x){return false}};
  try{
    var d=Object.getOwnPropertyDescriptor(Document.prototype,'title');
    if(d&&d.set&&d.get)Object.defineProperty(document,'title',{configurable:true,
      get:function(){return d.get.call(document)},
      set:function(v){d.set.call(document,rt(v))}});
  }catch(e){}
  function txt(){
    if(document.title){var nt=rt(document.title);if(nt!==document.title)document.title=nt;}
    if(!document.body)return;
    var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),n;
    while(n=w.nextNode()){
      var p=n.parentNode&&n.parentNode.nodeName;
      if(p==='SCRIPT'||p==='STYLE'||p==='TEXTAREA'||keep(n.parentNode))continue;
      if(n.nodeValue&&/Roblox|ROBLOX/.test(n.nodeValue))n.nodeValue=r(n.nodeValue);
    }
    ['title','aria-label','alt','placeholder'].forEach(function(a){
      document.querySelectorAll('['+a+'*="Roblox"]').forEach(function(e){if(!keep(e))e.setAttribute(a,r(e.getAttribute(a)))});
    });
  }
  function watchTitle(){
    var t=document.querySelector('title');
    if(!t)return setTimeout(watchTitle,100);
    new MutationObserver(function(){
      var nt=rt(t.textContent);if(nt!==t.textContent)t.textContent=nt;
    }).observe(t,{childList:true,characterData:true,subtree:true});
  }
  function reveal(){
    var g=document.getElementById('ryzon-firstpaint');
    if(g)g.remove();
    document.documentElement.style.visibility='visible';
  }
  function run(){try{txt()}catch(e){}reveal()}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',run);else run();
  setTimeout(reveal,3000);
  watchTitle();
  setTimeout(txt,800);setTimeout(txt,2500);setTimeout(txt,6000);
})();
</script>
""";

    
    static string Retitle(string html)
    {
        var start = html.IndexOf("<title>", StringComparison.OrdinalIgnoreCase);
        if (start < 0) return html;
        var end = html.IndexOf("</title>", start, StringComparison.OrdinalIgnoreCase);
        if (end < 0) return html;
        var from = start + 7;
        var text = html[from..end];
        var cut = Math.Max(text.LastIndexOf(" - ", StringComparison.Ordinal), text.LastIndexOf(" | ", StringComparison.Ordinal));
        var renamed = cut < 0 ? text.Replace("Roblox", "Ronovi") : string.Concat(text.AsSpan(0, cut), text[cut..].Replace("Roblox", "Ronovi"));
        return renamed == text ? html : string.Concat(html.AsSpan(0, from), renamed, html.AsSpan(end));
    }

    [GeneratedRegex(@"<(script|style)\b[^>]*>.*?</\1>|<[^>]*>", RegexOptions.Singleline | RegexOptions.IgnoreCase)]
    private static partial Regex MarkupOrText();

    static string Rebrand(string html)
    {
        var sb = new StringBuilder(html.Length);
        var pos = 0;
        foreach (Match m in MarkupOrText().Matches(html))
        {
            sb.Append(RebrandText(html[pos..m.Index]));
            sb.Append(m.Value.StartsWith("<meta", StringComparison.OrdinalIgnoreCase) ? RebrandText(m.Value) : m.Value);
            pos = m.Index + m.Length;
        }
        sb.Append(RebrandText(html[pos..]));
        return sb.ToString();
    }

    static string RebrandText(string text) => Disclaimer().Replace(text, m => m.Groups[1].Success ? m.Value : "Ronovi")
        .Replace("ROBLOX", "RONOVI");

    [GeneratedRegex(@"(?<=\b(to|with|of|from) )Roblox Corporation|Roblox(?: Corporation)?")]
    private static partial Regex Disclaimer();

    static string HostPath(string host) => host.Equals("www", StringComparison.OrdinalIgnoreCase) ? "" : "/_h/" + host.ToLowerInvariant();
    
    public const string RulesVersion = "2026-12-07b";

    static readonly HashSet<string> ExternalSites = ["blog", "en.help", "help", "corp", "devforum", "about", "careers", "investor"];

    static string Prefix(Match m, string path) => m.Groups["s"].Value.Contains('\\') ? path.Replace("/", "\\/") : path;

    public static bool IsText(string? contentType) =>
        contentType is not null && (contentType.Contains("javascript") || contentType.Contains("css") || contentType.Contains("json") || contentType.Contains("html"));
}
