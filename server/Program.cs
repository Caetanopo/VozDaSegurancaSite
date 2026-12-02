// Voz da Segurança · VS Studio — servidor do site
//
// - Serve o site estático gerado pelo Astro (pasta wwwroot).
// - GET /api/youtube/latest: última transmissão do canal (ou a live em andamento),
//   consultando a API do YouTube AQUI no servidor, para a chave não ficar exposta no navegador.
//   Prioridade igual à do site antigo: live ao vivo agora → última live encerrada → último vídeo longo.
//   Usa a playlist de envios + detalhes dos vídeos (2 unidades de cota por consulta, contra 100–300
//   da busca usada no site antigo), com cache de 2 min (1 min durante uma live).
using System.Text.Json;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.Extensions.Caching.Memory;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddMemoryCache();
builder.Services.AddHttpClient("youtube", c =>
{
    c.BaseAddress = new Uri("https://www.googleapis.com/youtube/v3/");
    c.Timeout = TimeSpan.FromSeconds(8);
});
builder.Services.AddResponseCompression(o =>
{
    o.EnableForHttps = true;
    o.Providers.Add<BrotliCompressionProvider>();
    o.Providers.Add<GzipCompressionProvider>();
});

var app = builder.Build();

app.UseResponseCompression();

// Cabeçalhos de segurança básicos
app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h["X-Content-Type-Options"] = "nosniff";
    h["Referrer-Policy"] = "strict-origin-when-cross-origin";
    h["X-Frame-Options"] = "SAMEORIGIN";
    h["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
    await next();
});

// "/" → index.html, "/es/" → es/index.html, etc.
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx =>
    {
        var path = ctx.Context.Request.Path.Value ?? "";
        ctx.Context.Response.Headers.CacheControl =
            path.StartsWith("/_astro/") ? "public, max-age=31536000, immutable" // arquivos com hash no nome
            : path.EndsWith(".html") ? "no-cache"
            : "public, max-age=86400";
    },
});

app.MapGet("/api/youtube/latest", async (IHttpClientFactory http, IMemoryCache cache, IConfiguration cfg, ILoggerFactory lf) =>
{
    var apiKey = cfg["YouTube:ApiKey"];
    var channelId = cfg["YouTube:ChannelId"];
    if (string.IsNullOrWhiteSpace(apiKey) || string.IsNullOrWhiteSpace(channelId))
        return Results.NoContent(); // sem chave configurada: o site usa a lista de vídeos do canal

    var result = await cache.GetOrCreateAsync("yt-latest", async entry =>
    {
        entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(2);
        try
        {
            var client = http.CreateClient("youtube");
            // 1) últimos 15 envios do canal ("UC..." → playlist "UU...") — 1 unidade de cota
            var uploads = "UU" + channelId[2..];
            using var list = JsonDocument.Parse(await client.GetStringAsync(
                $"playlistItems?part=contentDetails&maxResults=15&playlistId={uploads}&key={apiKey}"));
            var ids = list.RootElement.GetProperty("items").EnumerateArray()
                .Select(i => i.GetProperty("contentDetails").GetProperty("videoId").GetString())
                .Where(id => !string.IsNullOrEmpty(id)).ToList();
            if (ids.Count == 0) return null;

            // 2) detalhes de todos de uma vez (ao vivo? foi live? duração) — 1 unidade de cota
            using var details = JsonDocument.Parse(await client.GetStringAsync(
                $"videos?part=snippet,contentDetails,liveStreamingDetails&id={string.Join(',', ids)}&key={apiKey}"));
            var videos = details.RootElement.GetProperty("items").EnumerateArray()
                .Select(v =>
                {
                    var sn = v.GetProperty("snippet");
                    var live = sn.GetProperty("liveBroadcastContent").GetString();
                    var wasLive = v.TryGetProperty("liveStreamingDetails", out var ls) && ls.TryGetProperty("actualEndTime", out _);
                    TimeSpan dur = TimeSpan.Zero;
                    try { dur = System.Xml.XmlConvert.ToTimeSpan(v.GetProperty("contentDetails").GetProperty("duration").GetString() ?? "PT0S"); } catch { }
                    return new { Id = v.GetProperty("id").GetString()!, Title = sn.GetProperty("title").GetString() ?? "", Live = live, WasLive = wasLive, Dur = dur };
                })
                .OrderBy(v => ids.IndexOf(v.Id)) // mais recente primeiro
                .ToList();

            // Mesma prioridade do site antigo: ao vivo agora → última live → último vídeo longo (sem Shorts)
            var pick = videos.FirstOrDefault(v => v.Live == "live")
                ?? videos.FirstOrDefault(v => v.WasLive)
                ?? videos.FirstOrDefault(v => v.Live == "none" && v.Dur >= TimeSpan.FromMinutes(4))
                ?? videos.FirstOrDefault(v => v.Live == "none");
            if (pick is null) return null;
            if (pick.Live == "live") entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(1);
            return new LatestVideo(pick.Id, pick.Title, pick.Live == "live");
        }
        catch (Exception ex)
        {
            lf.CreateLogger("YouTube").LogWarning(ex, "Falha ao consultar a API do YouTube");
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(30);
            return null;
        }
    });

    return result is null ? Results.NoContent() : Results.Ok(result);
});

app.Run();

record LatestVideo(string VideoId, string Title, bool IsLive);
