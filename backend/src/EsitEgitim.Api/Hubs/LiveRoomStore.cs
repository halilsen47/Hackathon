using System.Collections.Concurrent;
using System.Text.Json;
using EsitEgitim.Core.Application.Live;
using Microsoft.AspNetCore.SignalR;

namespace EsitEgitim.Api.Hubs;

public class LiveOptions
{
    public const string Section = "Live";

    /// <summary>Altyazının rahat okunabildiği üst konuşma hızı (kelime/dk). Üstünde eğitmene uyarı gider.</summary>
    public int MaxWordsPerMinute { get; set; } = 150;
    /// <summary>Konuşma hızının ölçüldüğü kayan pencere (sn).</summary>
    public int PaceWindowSeconds { get; set; } = 20;
    /// <summary>Hız hesaplanmadan önce pencerede olması gereken en az kelime (kısa cümlelerde yanlış alarmı önler).</summary>
    public int MinWordsForPace { get; set; } = 20;
    /// <summary>Konuşma ile altyazının ekrana düşmesi arasındaki kabul edilebilir gecikme (ms).</summary>
    public int MaxCaptionLatencyMs { get; set; } = 3000;
    /// <summary>Aynı odada iki uyarı arasındaki en kısa süre (sn).</summary>
    public int WarningCooldownSeconds { get; set; } = 15;

    public int MaxWhiteboardOps { get; set; } = 3000;
    public int MaxOpBytes { get; set; } = 16_384;
    public int MaxCaptionsPerSecond { get; set; } = 5;
    public int MaxWhiteboardOpsPerSecond { get; set; } = 30;
}

public record RoomMember(Guid UserId, string Name, string Role, bool CanDraw);

public record CaptionDto(Guid SessionId, Guid SpeakerId, string SpeakerName, string Text, bool IsFinal, DateTime At);

/// <summary>JoinSession'ın dönüşü: odaya geç katılan da tahtayı ve son altyazıları görür.</summary>
public record RoomSnapshot(
    Guid SessionId,
    string Title,
    string Role,
    bool CanDraw,
    bool CaptionsEnabled,
    IReadOnlyList<RoomMember> Members,
    IReadOnlyList<JsonElement> Whiteboard,
    IReadOnlyList<CaptionDto> Captions);

/// <summary>"paceWarning" olayı. Reason: "tooFast" (konuşma hızı) veya "captionLag" (altyazı gecikmesi).</summary>
public record PaceWarning(Guid SessionId, string Reason, int WordsPerMinute, int Limit, int? LatencyMs);

/// <summary>
/// Canlı oturum odalarının bellekteki durumu: bağlı üyeler, tahta içeriği, son altyazılar,
/// konuşma hızı penceresi. Oturum bitince silinir. Tek sunucu varsayımı (kuyruk kilitleri gibi).
/// </summary>
public class LiveRoomStore(Microsoft.Extensions.Options.IOptions<LiveOptions> options)
{
    private static readonly HashSet<string> ShapeTypes = ["stroke", "shape", "text", "formula"];
    private const int MaxStoredCaptions = 50;
    private const int MaxCaptionLength = 500;

    private readonly LiveOptions _opt = options.Value;
    private readonly ConcurrentDictionary<Guid, Room> _rooms = new();
    private readonly ConcurrentDictionary<string, ConcurrentDictionary<Guid, byte>> _connectionRooms = new();

    public static string Group(Guid sessionId) => $"session:{sessionId}";

    public RoomSnapshot Join(RoomAccess access, string connectionId, Guid userId, string name)
    {
        var room = _rooms.GetOrAdd(access.SessionId, _ => new Room(access.VolunteerId));
        lock (room)
        {
            room.Title = access.Title;
            room.CaptionsEnabled = access.CaptionsEnabled;
            room.Connections[connectionId] = new Conn(userId, name, access.IsVolunteer);
            _connectionRooms.GetOrAdd(connectionId, _ => new()).TryAdd(access.SessionId, 0);

            return new RoomSnapshot(access.SessionId, access.Title,
                access.IsVolunteer ? "Volunteer" : "Student",
                room.CanDraw(userId), access.CaptionsEnabled,
                room.Members(), room.Ops.Select(o => o.Op).ToList(), room.Captions.ToList());
        }
    }

    /// <summary>Bağlantıyı odadan çıkarır; üye listesi değiştiyse yeni listeyi döner.</summary>
    public IReadOnlyList<RoomMember>? Leave(Guid sessionId, string connectionId)
    {
        if (_connectionRooms.TryGetValue(connectionId, out var set)) set.TryRemove(sessionId, out _);
        if (!_rooms.TryGetValue(sessionId, out var room)) return null;
        lock (room)
        {
            return room.Connections.Remove(connectionId) ? room.Members() : null;
        }
    }

    /// <summary>Bağlantı koptuğunda tüm odalardan çıkarır.</summary>
    public IEnumerable<(Guid SessionId, IReadOnlyList<RoomMember> Members)> LeaveAll(string connectionId)
    {
        if (!_connectionRooms.TryRemove(connectionId, out var set)) yield break;
        foreach (var sessionId in set.Keys)
            if (Leave(sessionId, connectionId) is { } members)
                yield return (sessionId, members);
    }

    public void Close(Guid sessionId) => _rooms.TryRemove(sessionId, out _);

    public (CaptionDto Caption, PaceWarning? Warning) AddCaption(
        Guid sessionId, string connectionId, string text, bool isFinal, int? latencyMs)
    {
        text = (text ?? "").Trim();
        if (text.Length == 0) throw new HubException("Altyazı metni boş olamaz.");
        if (text.Length > MaxCaptionLength) text = text[..MaxCaptionLength];

        var room = GetRoom(sessionId);
        lock (room)
        {
            var conn = room.Member(connectionId);
            ThrottleOrThrow(conn.CaptionRate, _opt.MaxCaptionsPerSecond, "Altyazı çok sık gönderiliyor.");

            var now = DateTime.UtcNow;
            var caption = new CaptionDto(sessionId, conn.UserId, conn.Name, text, isFinal, now);
            if (isFinal)
            {
                room.Captions.Enqueue(caption);
                while (room.Captions.Count > MaxStoredCaptions) room.Captions.Dequeue();
            }

            // Konuşma hızı / gecikme uyarısı yalnızca eğitmen için
            PaceWarning? warning = null;
            if (conn.IsVolunteer)
            {
                if (isFinal)
                {
                    room.PaceWindow.Enqueue((now, CountWords(text)));
                }
                var windowStart = now.AddSeconds(-_opt.PaceWindowSeconds);
                while (room.PaceWindow.Count > 0 && room.PaceWindow.Peek().At < windowStart) room.PaceWindow.Dequeue();

                var words = room.PaceWindow.Sum(x => x.Words);
                var wpm = (int)Math.Round(words * 60.0 / _opt.PaceWindowSeconds);
                var cooledDown = now - room.LastWarningAt >= TimeSpan.FromSeconds(_opt.WarningCooldownSeconds);

                if (cooledDown && latencyMs > _opt.MaxCaptionLatencyMs)
                    warning = new PaceWarning(sessionId, "captionLag", wpm, _opt.MaxWordsPerMinute, latencyMs);
                else if (cooledDown && words >= _opt.MinWordsForPace && wpm > _opt.MaxWordsPerMinute)
                    warning = new PaceWarning(sessionId, "tooFast", wpm, _opt.MaxWordsPerMinute, latencyMs);

                if (warning is not null) room.LastWarningAt = now;
            }
            return (caption, warning);
        }
    }

    /// <summary>
    /// Tahta işlemini doğrular ve saklar. Desteklenen "type" değerleri:
    /// stroke | shape | text | formula ("id" zorunlu; aynı id gelirse günceller),
    /// erase ("targetId" siler), clear (tümünü siler).
    /// </summary>
    public JsonElement ApplyWhiteboardOp(Guid sessionId, string connectionId, JsonElement op)
    {
        if (op.ValueKind != JsonValueKind.Object || !op.TryGetProperty("type", out var typeProp)
            || typeProp.ValueKind != JsonValueKind.String)
            throw new HubException("Tahta işlemi bir JSON nesnesi olmalı ve 'type' alanı içermeli.");
        var raw = op.GetRawText();
        if (raw.Length > _opt.MaxOpBytes)
            throw new HubException("Tahta işlemi çok büyük; çizgiyi parçalara bölün.");

        var type = typeProp.GetString()!;
        var room = GetRoom(sessionId);
        lock (room)
        {
            var conn = room.Member(connectionId);
            if (!room.CanDraw(conn.UserId))
                throw new HubException("Tahtaya yazma izniniz yok.");
            ThrottleOrThrow(conn.OpRate, _opt.MaxWhiteboardOpsPerSecond, "Tahtaya çok hızlı veri gönderiliyor.");

            var stored = op.Clone();
            if (ShapeTypes.Contains(type))
            {
                var id = ReadId(op, "id");
                var index = room.Ops.FindIndex(o => o.Id == id);
                if (index >= 0)
                {
                    room.Ops[index] = (id, stored);
                }
                else
                {
                    if (room.Ops.Count >= _opt.MaxWhiteboardOps)
                        throw new HubException("Tahta dolu; temizleyip devam edin.");
                    room.Ops.Add((id, stored));
                }
            }
            else if (type == "erase")
            {
                var targetId = ReadId(op, "targetId");
                room.Ops.RemoveAll(o => o.Id == targetId);
            }
            else if (type == "clear")
            {
                room.Ops.Clear();
            }
            else
            {
                throw new HubException($"Bilinmeyen tahta işlemi: '{type}'.");
            }
            return stored;
        }
    }

    public IReadOnlyList<RoomMember> SetDrawPermission(Guid sessionId, string connectionId, Guid studentId, bool canDraw)
    {
        var room = GetRoom(sessionId);
        lock (room)
        {
            if (!room.Member(connectionId).IsVolunteer)
                throw new HubException("Kalem yetkisini yalnızca eğitmen verebilir.");
            if (canDraw) room.Drawers.Add(studentId);
            else room.Drawers.Remove(studentId);
            return room.Members();
        }
    }

    // ---------------------------------------------------------------- İç yapı

    private Room GetRoom(Guid sessionId) =>
        _rooms.TryGetValue(sessionId, out var room)
            ? room
            : throw new HubException("Bu oturum odasına bağlı değilsiniz.");

    private static string ReadId(JsonElement op, string name)
    {
        if (!op.TryGetProperty(name, out var p) || p.ValueKind != JsonValueKind.String
            || p.GetString() is not { Length: > 0 and <= 64 } id)
            throw new HubException($"Tahta işleminde '{name}' alanı (en fazla 64 karakter) zorunlu.");
        return id;
    }

    private static int CountWords(string text) =>
        text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Length;

    private static void ThrottleOrThrow(RateCounter counter, int perSecond, string message)
    {
        var second = DateTime.UtcNow.Ticks / TimeSpan.TicksPerSecond;
        if (counter.Second != second)
        {
            counter.Second = second;
            counter.Count = 0;
        }
        if (++counter.Count > perSecond) throw new HubException(message);
    }

    private sealed class RateCounter
    {
        public long Second;
        public int Count;
    }

    private sealed record Conn(Guid UserId, string Name, bool IsVolunteer)
    {
        public RateCounter CaptionRate { get; } = new();
        public RateCounter OpRate { get; } = new();
    }

    private sealed class Room(Guid volunteerId)
    {
        public Guid VolunteerId { get; } = volunteerId;
        public string Title { get; set; } = "";
        public bool CaptionsEnabled { get; set; }
        public Dictionary<string, Conn> Connections { get; } = new();
        /// <summary>Eğitmenin kalem yetkisi verdiği öğrenciler.</summary>
        public HashSet<Guid> Drawers { get; } = [];
        public List<(string Id, JsonElement Op)> Ops { get; } = [];
        public Queue<CaptionDto> Captions { get; } = new();
        public Queue<(DateTime At, int Words)> PaceWindow { get; } = new();
        public DateTime LastWarningAt { get; set; } = DateTime.MinValue;

        public bool CanDraw(Guid userId) => userId == VolunteerId || Drawers.Contains(userId);

        public Conn Member(string connectionId) =>
            Connections.TryGetValue(connectionId, out var c)
                ? c
                : throw new HubException("Bu oturum odasına bağlı değilsiniz.");

        public IReadOnlyList<RoomMember> Members() =>
            Connections.Values
                .GroupBy(c => c.UserId)
                .Select(g => g.First())
                .Select(c => new RoomMember(c.UserId, c.Name, c.IsVolunteer ? "Volunteer" : "Student", CanDraw(c.UserId)))
                .OrderByDescending(m => m.Role == "Volunteer").ThenBy(m => m.Name)
                .ToList();
    }
}
