using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

// Downloads Roblox item files and makes them readable for a 2016 RCCService. Kept to C# 5 for Windows PowerShell.
public static class RovixAssets
{
    const int MaxSize = 30 * 1024 * 1024;

    // Downloads the files that aren't in the folder yet, a few at a time, and returns the ids that are there.
    // An empty file remembers for a day that Roblox doesn't give one out. Its name differs for every key, so a new key tries again.
    public static long[] Fetch(long[] ids, string folder, string key)
    {
        ServicePointManager.DefaultConnectionLimit = 16;
        var ready = new bool[ids.Length];
        try
        {
            Parallel.For(0, ids.Length, new ParallelOptions { MaxDegreeOfParallelism = 8 }, i =>
            {
                var file = Path.Combine(folder, ids[i].ToString());
                var none = file + (string.IsNullOrEmpty(key) ? ".none" : ".none-" + Name(key));
                if (File.Exists(file)) { ready[i] = true; return; }
                if (File.Exists(none) && File.GetLastWriteTimeUtc(none) > DateTime.UtcNow.AddDays(-1)) return;
                var data = Download(ids[i], key);
                if (data == null && KeyRefused) return;
                if (data == null) { File.WriteAllBytes(none, new byte[0]); return; }
                var part = file + "." + Guid.NewGuid().ToString("N");
                File.WriteAllBytes(part, data);
                try { File.Move(part, file); } catch (IOException) { File.Delete(part); }
                ready[i] = true;
            });
        }
        catch (AggregateException errors) { throw errors.Flatten().InnerExceptions[0]; }
        var found = new List<long>();
        for (var i = 0; i < ids.Length; i++) if (ready[i]) found.Add(ids[i]);
        return found.ToArray();
    }

    // What Roblox said the last time it turned the key down, and whether that was about the key itself.
    public static string Refusal = "";
    public static volatile bool KeyRefused;

    public static string Name(string key)
    {
        using (var hash = System.Security.Cryptography.SHA256.Create())
            return BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(key)), 0, 6).Replace("-", "").ToLowerInvariant();
    }

    // Returns null when the key can download this item, and otherwise what Roblox answered.
    public static string Check(long id, string key)
    {
        Refusal = "";
        KeyRefused = false;
        var answer = Request(KeyAddress + id, key);
        if (answer == null) return Refusal;
        var text = Encoding.UTF8.GetString(answer);
        return Location.IsMatch(text) ? null : "Roblox sent no file: " + Short(text);
    }

    const string KeyAddress = "https://apis.roblox.com/asset-delivery-api/v1/assetId/";
    static readonly Regex Location = new Regex("\"location\"\\s*:\\s*\"(https:[^\"]+)\"");
    static string Short(string text) { text = Regex.Replace(text, "\\s+", " ").Trim(); return text.Length > 300 ? text.Substring(0, 300) : text; }

    // Returns null when Roblox doesn't give the file out, and throws when it couldn't be asked.
    static byte[] Download(long id, string key)
    {
        var data = Request("https://assetdelivery.roblox.com/v1/asset/?id=" + id, null);
        if (data == null && !string.IsNullOrEmpty(key))
        {
            // With a key, Roblox answers with a temporary address for the file.
            var answer = Request(KeyAddress + id, key);
            var match = answer == null ? Match.Empty : Location.Match(Encoding.UTF8.GetString(answer));
            if (match.Success) data = Request(Regex.Unescape(match.Groups[1].Value), null);
        }
        return data == null ? null : Convert(data);
    }

    static byte[] Request(string address, string key)
    {
        var request = (HttpWebRequest)WebRequest.Create(address);
        request.Timeout = 20000;
        request.ReadWriteTimeout = 20000;
        if (key != null)
        {
            request.Headers["x-api-key"] = key;
            request.AllowAutoRedirect = false;
        }
        try
        {
            using (var response = request.GetResponse())
            using (var stream = response.GetResponseStream())
                return Unzip(ReadAll(stream));
        }
        catch (WebException error)
        {
            var response = error.Response as HttpWebResponse;
            if (response == null) throw;
            var status = (int)response.StatusCode;
            if (key != null)
            {
                var text = "";
                try { using (var stream = response.GetResponseStream()) text = Encoding.UTF8.GetString(Unzip(ReadAll(stream))); } catch (IOException) { } catch (WebException) { }
                Refusal = status + " " + Short(text);
                if (status == 401) KeyRefused = true;
            }
            response.Close();
            if (status == 429 || status >= 500) throw;
            return null;
        }
    }

    static byte[] ReadAll(Stream stream)
    {
        var result = new MemoryStream();
        var buffer = new byte[81920];
        int count;
        while ((count = stream.Read(buffer, 0, buffer.Length)) > 0)
        {
            result.Write(buffer, 0, count);
            if (result.Length > MaxSize) throw new InvalidDataException("The file is too large.");
        }
        return result.ToArray();
    }

    static byte[] Unzip(byte[] data)
    {
        if (data.Length < 2 || data[0] != 0x1f || data[1] != 0x8b) return data;
        using (var zip = new GZipStream(new MemoryStream(data), CompressionMode.Decompress)) return ReadAll(zip);
    }

    static bool StartsWith(byte[] data, string text)
    {
        if (data.Length < text.Length) return false;
        for (var i = 0; i < text.Length; i++) if (data[i] != text[i]) return false;
        return true;
    }

    public static byte[] Convert(byte[] data)
    {
        if (StartsWith(data, "version ") && !StartsWith(data, "version 1.") && !StartsWith(data, "version 2.")) return null;
        return StartsWith(data, "<roblox!") ? ShortenNumbers(data) : data;
    }

    // Body parts now store their mesh numbers as 64-bit values, which this RCCService refuses. The numbers it can use fit in 32 bits.
    static byte[] ShortenNumbers(byte[] data)
    {
        const int header = 32;
        var counts = new Dictionary<int, int>();
        var output = new MemoryStream();
        output.Write(data, 0, header);
        var at = header;
        while (at + 16 <= data.Length)
        {
            var name = Encoding.ASCII.GetString(data, at, 4);
            int packed = BitConverter.ToInt32(data, at + 4), size = BitConverter.ToInt32(data, at + 8), stored = packed == 0 ? size : packed;
            if (stored < 0 || size < 0 || size > MaxSize || stored > data.Length - at - 16) throw new InvalidDataException("The item file is damaged.");
            byte[] changed = null;
            if (name == "INST" || name == "PROP")
            {
                var chunk = new byte[size];
                if (packed == 0) Array.Copy(data, at + 16, chunk, 0, size); else Unpack(data, at + 16, packed, chunk);
                int type = BitConverter.ToInt32(chunk, 0), after = 8 + BitConverter.ToInt32(chunk, 4);
                if (name == "INST") counts[type] = BitConverter.ToInt32(chunk, after + 1);
                else if (chunk[after] == 27 && counts.ContainsKey(type) && chunk.Length == after + 1 + counts[type] * 8)
                {
                    // Bytes are stored highest first for all values together, so the upper half is one block.
                    var half = counts[type] * 4;
                    changed = new byte[chunk.Length - half];
                    Array.Copy(chunk, changed, after + 1);
                    changed[after] = 3;
                    Array.Copy(chunk, after + 1 + half, changed, after + 1, half);
                }
            }
            if (changed == null) output.Write(data, at, 16 + stored);
            else
            {
                output.Write(data, at, 4);
                output.Write(new byte[4], 0, 4);
                output.Write(BitConverter.GetBytes(changed.Length), 0, 4);
                output.Write(new byte[4], 0, 4);
                output.Write(changed, 0, changed.Length);
            }
            at += 16 + stored;
            if (name.StartsWith("END")) break;
        }
        return output.ToArray();
    }

    // LZ4 block format. Array bounds checks reject damaged input.
    static void Unpack(byte[] input, int at, int length, byte[] output)
    {
        int end = at + length, to = 0;
        while (at < end)
        {
            int token = input[at++], literals = token >> 4;
            if (literals == 15) { int more; do { more = input[at++]; literals += more; } while (more == 255); }
            Array.Copy(input, at, output, to, literals);
            at += literals;
            to += literals;
            if (at >= end) break;
            int offset = input[at] | input[at + 1] << 8, match = (token & 15) + 4;
            at += 2;
            if (match == 19) { int more; do { more = input[at++]; match += more; } while (more == 255); }
            if (offset == 0) throw new InvalidDataException("The item file is damaged.");
            for (; match > 0; match--, to++) output[to] = output[to - offset];
        }
    }
}
