import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { MapPin, Mic, Square, Play, Pause, Download, Trash2, CloudSun, Tag, Navigation, Waves, Bird, Wind, Bug, Trees, Save, ListMusic, Clock, FileText, Database, ExternalLink } from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";

function cx(...classes) {
  return classes.filter(Boolean).join(" ");
}

function Button({ className = "", variant, disabled, ...props }) {
  return (
    <button
      disabled={disabled}
      className={cx(
        "inline-flex items-center justify-center px-4 py-2 text-sm font-medium transition active:scale-[0.99] disabled:pointer-events-none disabled:opacity-40",
        variant === "secondary" ? "bg-white/10 text-white hover:bg-white/20" : "bg-white text-stone-950 hover:bg-stone-200",
        className
      )}
      {...props}
    />
  );
}

function Card({ className = "", ...props }) {
  return <div className={className} {...props} />;
}

function CardContent({ className = "", ...props }) {
  return <div className={className} {...props} />;
}

const FIELD_TAGS = [
  { label: "沢", icon: Waves },
  { label: "鳥", icon: Bird },
  { label: "風", icon: Wind },
  { label: "虫", icon: Bug },
  { label: "森", icon: Trees },
  { label: "雨", icon: CloudSun },
  { label: "朝", icon: Clock },
  { label: "人工音あり", icon: Navigation },
  { label: "使える素材", icon: Save },
  { label: "再録したい", icon: FileText },
];

const WEATHER_OPTIONS = ["晴れ", "曇り", "雨", "霧", "雪", "強風", "不明"];
const TARGET_OPTIONS = ["沢・水音", "鳥", "虫", "風", "雨", "森の環境音", "足音", "集落", "その他"];

const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/aac",
  "audio/mpeg",
];

function getSupportedMimeType() {
  if (typeof window === "undefined" || !window.MediaRecorder || !MediaRecorder.isTypeSupported) return "";
  return MIME_CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function getDeviceStatus() {
  const mimeType = getSupportedMimeType();
  return {
    secure: typeof window !== "undefined" ? window.isSecureContext : false,
    mediaDevices: typeof navigator !== "undefined" ? !!navigator.mediaDevices?.getUserMedia : false,
    mediaRecorder: typeof window !== "undefined" ? !!window.MediaRecorder : false,
    mimeType: mimeType || "browser default",
    userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
  };
}

function getRecorderFileExtension(mimeType) {
  if (!mimeType) return "webm";
  if (mimeType.includes("mp4")) return "m4a";
  if (mimeType.includes("aac")) return "aac";
  if (mimeType.includes("mpeg")) return "mp3";
  return "webm";
}

const DB_NAME = "mountain-field-recorder-db";
const DB_VERSION = 1;
const STORE_NAME = "recordings";
const TAKENOKO_TILE_URL = import.meta.env.VITE_TAKENOKO_TILE_URL || "";
const TAKENOKO_TILE_ATTRIBUTION = import.meta.env.VITE_TAKENOKO_TILE_ATTRIBUTION || "takenoko-map";

L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

function formatTime(seconds) {
  const h = String(Math.floor(seconds / 3600)).padStart(2, "0");
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return h === "00" ? `${m}:${s}` : `${h}:${m}:${s}`;
}

function formatDateTime(date) {
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function safeFileName(name) {
  const invalidChars = ["/", ":", "*", "?", "\"", "<", ">", "|"];
  let result = name || "field-recording";
  invalidChars.forEach((char) => {
    result = result.split(char).join("-");
  });
  return result.split(" ").filter(Boolean).join("-").slice(0, 60);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function openRecorderDb() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      reject(new Error("IndexedDB is not supported."));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function idbGetAllRecordings() {
  const db = await openRecorderDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const request = tx.objectStore(STORE_NAME).getAll();
    request.onsuccess = () => {
      db.close();
      resolve(request.result || []);
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function idbPutRecording(item) {
  const db = await openRecorderDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const request = tx.objectStore(STORE_NAME).put(item);
    request.onsuccess = () => {
      db.close();
      resolve();
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function idbDeleteRecording(id) {
  const db = await openRecorderDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const request = tx.objectStore(STORE_NAME).delete(id);
    request.onsuccess = () => {
      db.close();
      resolve();
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

async function idbClearRecordings() {
  const db = await openRecorderDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const request = tx.objectStore(STORE_NAME).clear();
    request.onsuccess = () => {
      db.close();
      resolve();
    };
    request.onerror = () => {
      db.close();
      reject(request.error);
    };
  });
}

function getRecordingMapPoints(recordings) {
  return recordings
    .filter((item) => Number.isFinite(item.location?.lat) && Number.isFinite(item.location?.lng))
    .map((item) => ({
      id: item.id,
      title: item.title,
      place: item.place,
      lat: item.location.lat,
      lng: item.location.lng,
      createdAt: item.createdAt,
      audioUrl: item.url,
    }));
}

function buildOpenStreetMapUrl(points) {
  if (points.length === 0) return "https://www.openstreetmap.org";

  const bounds = points.reduce(
    (acc, point) => ({
      minLat: Math.min(acc.minLat, point.lat),
      minLng: Math.min(acc.minLng, point.lng),
      maxLat: Math.max(acc.maxLat, point.lat),
      maxLng: Math.max(acc.maxLng, point.lng),
    }),
    { minLat: points[0].lat, minLng: points[0].lng, maxLat: points[0].lat, maxLng: points[0].lng }
  );

  const params = new URLSearchParams({
    mlat: String(points[0].lat),
    mlon: String(points[0].lng),
  });

  if (points.length > 1) {
    params.set("bbox", `${bounds.minLng},${bounds.minLat},${bounds.maxLng},${bounds.maxLat}`);
  }

  return `https://www.openstreetmap.org/?${params.toString()}#map=15/${points[0].lat}/${points[0].lng}`;
}

function buildRecordingsGeoJson(points) {
  return {
    type: "FeatureCollection",
    features: points.map((point) => ({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [point.lng, point.lat],
      },
      properties: {
        id: point.id,
        title: point.title,
        place: point.place,
        createdAt: point.createdAt?.toISOString?.() || "",
      },
    })),
  };
}

function buildMapPopup(point) {
  const audio = point.audioUrl
    ? `<audio controls preload="none" src="${escapeHtml(point.audioUrl)}" style="display:block;width:220px;margin-top:8px"></audio>`
    : "";

  return [
    `<strong>${escapeHtml(point.title)}</strong>`,
    escapeHtml(point.place),
    `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`,
    audio,
  ].filter(Boolean).join("<br>");
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function LeafletRecordingMap({ points }) {
  const mapRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const baseLayerRef = useRef(null);
  const markerRefs = useRef([]);
  const osmUrl = useMemo(() => buildOpenStreetMapUrl(points), [points]);

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    mapInstanceRef.current = L.map(mapRef.current, {
      zoomControl: true,
      scrollWheelZoom: true,
    }).setView([35.681236, 139.767125], 12);

    const tileUrl = TAKENOKO_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
    const attribution = TAKENOKO_TILE_URL
      ? `${TAKENOKO_TILE_ATTRIBUTION} | &copy; OpenStreetMap contributors`
      : "&copy; OpenStreetMap contributors";

    baseLayerRef.current = L.tileLayer(tileUrl, {
      maxZoom: 19,
      attribution,
    }).addTo(mapInstanceRef.current);

    return () => {
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
      baseLayerRef.current = null;
      markerRefs.current = [];
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    markerRefs.current.forEach((marker) => marker.remove());
    markerRefs.current = [];

    if (points.length === 0) return;

    const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng]));
    points.forEach((point) => {
      const marker = L.marker([point.lat, point.lng])
        .bindPopup(buildMapPopup(point), { maxWidth: 260 })
        .addTo(map);

      markerRefs.current.push(marker);
    });

    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], 15);
    } else {
      map.fitBounds(bounds, { padding: [36, 36] });
    }
  }, [points]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapInstanceRef.current?.invalidateSize();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [points]);

  return (
    <Card className="rounded-[2rem] border-white/10 bg-white/10 text-white shadow-2xl backdrop-blur">
      <CardContent className="p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5" />
            <h2 className="text-xl font-semibold">Leaflet / OpenStreetMap</h2>
            <span className="rounded-full bg-white/10 px-2 py-1 text-xs text-stone-300">{points.length} pins</span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={() => downloadBlob("field-recording-points.geojson", new Blob([JSON.stringify(buildRecordingsGeoJson(points), null, 2)], { type: "application/geo+json;charset=utf-8" }))} disabled={points.length === 0} variant="secondary" className="rounded-2xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-40">
              <Download className="mr-2 h-4 w-4" />
              GeoJSON
            </Button>
            <a href={osmUrl} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center rounded-2xl bg-white/10 px-4 py-2 text-sm font-medium text-white transition hover:bg-white/20">
              <ExternalLink className="mr-2 h-4 w-4" />
              OpenStreetMap
            </a>
          </div>
        </div>

        {points.length === 0 && (
          <div className="mb-3 rounded-3xl border border-dashed border-white/15 bg-stone-950/40 p-8 text-center text-stone-300">No saved GPS points yet.</div>
        )}
        <div ref={mapRef} className="h-[22rem] overflow-hidden rounded-3xl bg-stone-950/60" />

        {points.length > 0 && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {points.slice(0, 6).map((point) => (
              <div key={point.id} className="rounded-2xl bg-stone-950/50 p-3 text-xs text-stone-300">
                <div className="truncate font-medium text-white">{point.title}</div>
                <div className="mt-1">{point.lat.toFixed(5)}, {point.lng.toFixed(5)}</div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function MountainFieldRecorderPrototype() {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [location, setLocation] = useState(null);
  const [locationStatus, setLocationStatus] = useState("未取得");
  const [recordings, setRecordings] = useState([]);
  const [audioUrl, setAudioUrl] = useState(null);
  const [audioBlob, setAudioBlob] = useState(null);
  const [error, setError] = useState("");
  const [storageStatus, setStorageStatus] = useState("読み込み中...");
  const [deviceStatus, setDeviceStatus] = useState(() => getDeviceStatus());

  const [form, setForm] = useState({
    title: "",
    place: "",
    target: "沢・水音",
    weather: "不明",
    memo: "",
    tags: ["沢"],
  });

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  const selectedTagSet = useMemo(() => new Set(form.tags), [form.tags]);
  const mapPoints = useMemo(() => getRecordingMapPoints(recordings), [recordings]);

  useEffect(() => {
    let cancelled = false;

    const mimeType = getSupportedMimeType();
    const deviceStatusTimer = window.setTimeout(() => setDeviceStatus({
      secure: typeof window !== "undefined" ? window.isSecureContext : false,
      mediaDevices: typeof navigator !== "undefined" ? !!navigator.mediaDevices?.getUserMedia : false,
      mediaRecorder: typeof window !== "undefined" ? !!window.MediaRecorder : false,
      mimeType: mimeType || "ブラウザ自動判定",
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
    }), 0);

    async function restoreRecordings() {
      try {
        const saved = await idbGetAllRecordings();
        if (cancelled) return;

        const restored = saved
          .map((item) => ({
            ...item,
            url: URL.createObjectURL(item.blob),
            createdAt: new Date(item.createdAt),
            location: item.location
              ? {
                ...item.location,
                timestamp: item.location.timestamp ? new Date(item.location.timestamp) : null,
              }
              : null,
          }))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

        setRecordings(restored);
        setStorageStatus(restored.length > 0 ? "端末内から復元済み" : "端末内保存OK");
      } catch {
        if (!cancelled) {
          setStorageStatus("保存機能エラー");
          setError("端末内保存の読み込みに失敗しました。プライベートブラウズや容量制限の可能性があります。");
        }
      }
    }

    restoreRecordings();

    return () => {
      cancelled = true;
      window.clearTimeout(deviceStatusTimer);
      stopTimer();
      setRecordings((current) => {
        current.forEach((item) => {
          if (item.url) URL.revokeObjectURL(item.url);
        });
        return current;
      });
    };
  }, []);

  const updateForm = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleTag = (tag) => {
    setForm((prev) => {
      const exists = prev.tags.includes(tag);
      return {
        ...prev,
        tags: exists ? prev.tags.filter((item) => item !== tag) : [...prev.tags, tag],
      };
    });
  };

  const getLocation = () => {
    setError("");
    if (!navigator.geolocation) {
      setLocationStatus("この端末ではGPSが使えません");
      return;
    }
    setLocationStatus("取得中...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          altitude: pos.coords.altitude,
          timestamp: new Date(pos.timestamp),
        };
        setLocation(coords);
        setLocationStatus("取得済み");
      },
      () => {
        setLocationStatus("取得失敗");
        setError("位置情報の取得に失敗しました。ブラウザの位置情報権限を確認してください。");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  const startTimer = () => {
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setSeconds((prev) => prev + 1);
    }, 1000);
  };

  function stopTimer() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  const startRecording = async () => {
    setError("");
    setAudioBlob(null);
    setAudioUrl(null);
    setSeconds(0);

    if (!window.isSecureContext) {
      setError("このページは安全なHTTPS環境ではないため、スマホブラウザがマイクを許可しない可能性があります。Vercel / Netlify / GitHub PagesなどのHTTPS URLで開いてください。");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError("このブラウザではマイク取得APIが使えません。iPhoneならSafari最新版、AndroidならChrome最新版で試してください。ChatGPTアプリ内プレビューではなく、外部ブラウザで開く必要がある場合があります。");
      return;
    }

    if (!window.MediaRecorder) {
      setError("このブラウザではMediaRecorder APIが使えません。外部ブラウザでHTTPS公開URLを開いて試してください。");
      return;
    }

    try {
      if (!location) getLocation();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      const mimeType = getSupportedMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const url = URL.createObjectURL(blob);
        setAudioBlob(blob);
        setAudioUrl(url);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setIsRecording(true);
      setIsPaused(false);
      startTimer();
    } catch (err) {
      const name = err?.name || "UnknownError";
      const message = err?.message ? ` / ${err.message}` : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError(`マイクの使用が許可されませんでした。ブラウザのマイク権限を許可してください。エラー: ${name}${message}`);
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setError(`マイクが見つかりませんでした。外部マイク接続やOS側のマイク設定を確認してください。エラー: ${name}${message}`);
      } else if (name === "NotReadableError" || name === "TrackStartError") {
        setError(`マイクを開始できませんでした。他のアプリがマイクを使用中の可能性があります。エラー: ${name}${message}`);
      } else {
        setError(`録音開始に失敗しました。ChatGPT内プレビューではなく、HTTPS公開URLをスマホの外部ブラウザで開いて試してください。エラー: ${name}${message}`);
      }
    }
  };

  const pauseRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recorder.state === "recording") {
      recorder.pause();
      setIsPaused(true);
      stopTimer();
    } else if (recorder.state === "paused") {
      recorder.resume();
      setIsPaused(false);
      startTimer();
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    if (recorder.state !== "inactive") recorder.stop();
    setIsRecording(false);
    setIsPaused(false);
    stopTimer();
  };

  const saveRecording = async () => {
    if (!audioBlob || !audioUrl) {
      setError("保存できる録音データがありません。先に録音してください。");
      return;
    }

    const createdAt = new Date();
    const title = form.title.trim() || `${form.target} ${formatDateTime(createdAt)}`;
    const item = {
      id: crypto?.randomUUID?.() || String(Date.now()),
      title,
      place: form.place.trim(),
      target: form.target,
      weather: form.weather,
      memo: form.memo.trim(),
      tags: form.tags,
      duration: seconds,
      createdAt,
      location,
      blob: audioBlob,
      url: audioUrl,
      mimeType: audioBlob.type || getSupportedMimeType() || "audio/webm",
    };

    try {
      setStorageStatus("保存中...");
      const persistentItem = { ...item };
      delete persistentItem.url;
      await idbPutRecording(persistentItem);
      setRecordings((prev) => [item, ...prev]);
      setAudioBlob(null);
      setAudioUrl(null);
      setSeconds(0);
      setForm((prev) => ({ ...prev, title: "", memo: "" }));
      setStorageStatus("端末内に保存済み");
    } catch {
      setStorageStatus("保存失敗");
      setError("録音データの端末内保存に失敗しました。容量不足の場合は不要な録音を削除してください。");
    }
  };

  const deleteRecording = async (id) => {
    const ok = window.confirm("この録音を削除しますか？端末内の保存データからも削除されます。");
    if (!ok) return;

    const target = recordings.find((item) => item.id === id);
    try {
      await idbDeleteRecording(id);
      if (target?.url) URL.revokeObjectURL(target.url);
      setRecordings((prev) => prev.filter((item) => item.id !== id));
      setStorageStatus("削除しました");
    } catch {
      setError("録音データの削除に失敗しました。");
    }
  };

  const downloadRecording = (item) => {
    const a = document.createElement("a");
    a.href = item.url;
    const extension = getRecorderFileExtension(item.mimeType || item.blob?.type);
    a.download = `${safeFileName(item.title)}.${extension}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const downloadMetadata = () => {
    const rows = recordings.map((item) => ({
      title: item.title,
      createdAt: item.createdAt.toISOString(),
      duration: formatTime(item.duration),
      place: item.place,
      target: item.target,
      weather: item.weather,
      tags: item.tags.join(" / "),
      memo: item.memo,
      latitude: item.location?.lat ?? "",
      longitude: item.location?.lng ?? "",
      accuracy: item.location?.accuracy ?? "",
    }));
    const header = Object.keys(rows[0] || {
      title: "",
      createdAt: "",
      duration: "",
      place: "",
      target: "",
      weather: "",
      tags: "",
      memo: "",
      latitude: "",
      longitude: "",
      accuracy: "",
    });
    const quote = String.fromCharCode(34);
    const lineBreak = String.fromCharCode(10);
    const csv = [
      header.join(","),
      ...rows.map((row) => header.map((key) => `${quote}${String(row[key] ?? "").replaceAll(quote, quote + quote)}${quote}`).join(",")),
    ].join(lineBreak);
    const blob = new Blob([String.fromCharCode(65279) + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "field-recording-log.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const clearAllRecordings = async () => {
    if (recordings.length === 0) return;
    const ok = window.confirm("すべての録音を端末内保存から削除しますか？この操作は元に戻せません。");
    if (!ok) return;

    try {
      await idbClearRecordings();
      recordings.forEach((item) => {
        if (item.url) URL.revokeObjectURL(item.url);
      });
      setRecordings([]);
      setStorageStatus("すべて削除しました");
    } catch {
      setError("録音データの一括削除に失敗しました。");
    }
  };

  return (
    <div className="min-h-screen bg-stone-950 text-stone-50">
      <div className="fixed inset-0 opacity-40 pointer-events-none">
        <div className="absolute -top-32 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-emerald-500 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-80 w-80 rounded-full bg-lime-500 blur-3xl" />
      </div>

      <main className="relative mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-1 text-xs text-stone-200 backdrop-blur">
              <Mic className="h-3.5 w-3.5" />
              Mountain Field Recorder / IndexedDB Prototype
            </div>
            <h1 className="text-3xl font-semibold tracking-tight sm:text-5xl">山録</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-300 sm:text-base">
              山・森・沢・野鳥・風の音を、録音・メモ・タグ・GPS付きで端末内に保存するフィールドレコーディング用アプリです。
            </p>
          </div>
          <Button onClick={getLocation} className="h-12 rounded-2xl bg-white text-stone-950 hover:bg-stone-200">
            <MapPin className="mr-2 h-4 w-4" />
            現在地を取得
          </Button>
        </header>

        {error && <div className="mb-4 rounded-2xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">{error}</div>}

        <Card className="mb-5 rounded-[2rem] border-white/10 bg-white/10 text-white shadow-2xl backdrop-blur">
          <CardContent className="p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2 font-semibold">
              <Database className="h-4 w-4" />
              スマホ録音診断
            </div>
            <div className="grid gap-2 text-xs text-stone-300 sm:grid-cols-4">
              <div className="rounded-2xl bg-stone-950/50 p-3">HTTPS環境<br /><span className="text-base text-white">{deviceStatus.secure ? "OK" : "NG"}</span></div>
              <div className="rounded-2xl bg-stone-950/50 p-3">マイクAPI<br /><span className="text-base text-white">{deviceStatus.mediaDevices ? "OK" : "NG"}</span></div>
              <div className="rounded-2xl bg-stone-950/50 p-3">録音API<br /><span className="text-base text-white">{deviceStatus.mediaRecorder ? "OK" : "NG"}</span></div>
              <div className="rounded-2xl bg-stone-950/50 p-3">保存形式<br /><span className="text-base text-white">{deviceStatus.mimeType}</span></div>
            </div>
            <p className="mt-3 text-xs leading-5 text-stone-400">
              スマホで録音できない場合は、ChatGPT内のプレビューではなく、Vercel / Netlify / GitHub Pagesなどに公開したHTTPS URLをSafariまたはChromeで直接開いてください。
            </p>
          </CardContent>
        </Card>

        <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
          <Card className="overflow-hidden rounded-[2rem] border-white/10 bg-white/10 text-white shadow-2xl backdrop-blur">
            <CardContent className="p-4 sm:p-6">
              <div className="mb-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-3xl bg-stone-950/50 p-4">
                  <div className="mb-1 text-xs text-stone-400">GPS</div>
                  <div className="font-medium">{locationStatus}</div>
                  {location && (
                    <div className="mt-2 text-xs leading-5 text-stone-300">
                      緯度 {location.lat.toFixed(5)}<br />
                      経度 {location.lng.toFixed(5)}<br />
                      精度 約{Math.round(location.accuracy)}m
                    </div>
                  )}
                </div>
                <div className="rounded-3xl bg-stone-950/50 p-4">
                  <div className="mb-1 text-xs text-stone-400">録音状態</div>
                  <div className="font-medium">{isRecording ? (isPaused ? "一時停止中" : "録音中") : audioBlob ? "録音完了" : "待機中"}</div>
                  <div className="mt-2 text-xs text-stone-300">形式：WebM / Opus</div>
                </div>
                <div className="rounded-3xl bg-stone-950/50 p-4">
                  <div className="mb-1 flex items-center gap-1 text-xs text-stone-400"><Database className="h-3.5 w-3.5" />保存</div>
                  <div className="font-medium">{storageStatus}</div>
                  <div className="mt-2 text-xs text-stone-300">保存件数 {recordings.length}件</div>
                </div>
              </div>

              <motion.div animate={{ scale: isRecording && !isPaused ? [1, 1.03, 1] : 1 }} transition={{ repeat: isRecording && !isPaused ? Infinity : 0, duration: 1.2 }} className="mb-5 rounded-[2rem] border border-white/10 bg-stone-950/70 p-5 text-center">
                <div className="mx-auto mb-4 flex h-28 w-28 items-center justify-center rounded-full border border-white/10 bg-white/10 shadow-inner sm:h-36 sm:w-36">
                  <div className={`h-16 w-16 rounded-full ${isRecording && !isPaused ? "bg-red-500" : "bg-emerald-400"}`} />
                </div>
                <div className="font-mono text-5xl font-semibold tracking-tight sm:text-7xl">{formatTime(seconds)}</div>
                <div className="mt-2 text-sm text-stone-400">録音時間</div>
              </motion.div>

              <div className="grid gap-3 sm:grid-cols-3">
                {!isRecording ? (
                  <Button onClick={startRecording} className="h-14 rounded-2xl bg-red-500 text-white hover:bg-red-600 sm:col-span-2">
                    <Mic className="mr-2 h-5 w-5" />
                    録音開始
                  </Button>
                ) : (
                  <Button onClick={stopRecording} className="h-14 rounded-2xl bg-white text-stone-950 hover:bg-stone-200 sm:col-span-2">
                    <Square className="mr-2 h-5 w-5" />
                    停止
                  </Button>
                )}
                <Button onClick={pauseRecording} disabled={!isRecording} variant="secondary" className="h-14 rounded-2xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-40">
                  {isPaused ? <Play className="mr-2 h-5 w-5" /> : <Pause className="mr-2 h-5 w-5" />}
                  {isPaused ? "再開" : "一時停止"}
                </Button>
              </div>

              {audioUrl && (
                <div className="mt-5 rounded-3xl border border-emerald-400/20 bg-emerald-400/10 p-4">
                  <div className="mb-3 font-medium">録音プレビュー</div>
                  <audio src={audioUrl} controls className="w-full" />
                  <Button onClick={saveRecording} className="mt-4 h-12 w-full rounded-2xl bg-emerald-400 text-stone-950 hover:bg-emerald-300">
                    <Save className="mr-2 h-4 w-4" />
                    この録音を端末内に保存
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-[2rem] border-white/10 bg-white/10 text-white shadow-2xl backdrop-blur">
            <CardContent className="p-4 sm:p-6">
              <div className="mb-4 flex items-center gap-2">
                <FileText className="h-5 w-5" />
                <h2 className="text-xl font-semibold">録音メモ</h2>
              </div>

              <div className="space-y-4">
                <label className="block">
                  <span className="mb-1 block text-sm text-stone-300">タイトル</span>
                  <input value={form.title} onChange={(e) => updateForm("title", e.target.value)} placeholder="例：朝の沢沿いの水音" className="h-12 w-full rounded-2xl border border-white/10 bg-stone-950/60 px-4 text-white outline-none ring-emerald-400/40 placeholder:text-stone-500 focus:ring-4" />
                </label>

                <label className="block">
                  <span className="mb-1 block text-sm text-stone-300">場所メモ</span>
                  <input value={form.place} onChange={(e) => updateForm("place", e.target.value)} placeholder="例：富士見町 入笠山方面" className="h-12 w-full rounded-2xl border border-white/10 bg-stone-950/60 px-4 text-white outline-none ring-emerald-400/40 placeholder:text-stone-500 focus:ring-4" />
                </label>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 block text-sm text-stone-300">録音対象</span>
                    <select value={form.target} onChange={(e) => updateForm("target", e.target.value)} className="h-12 w-full rounded-2xl border border-white/10 bg-stone-950/60 px-4 text-white outline-none ring-emerald-400/40 focus:ring-4">
                      {TARGET_OPTIONS.map((option) => <option key={option}>{option}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm text-stone-300">天気</span>
                    <select value={form.weather} onChange={(e) => updateForm("weather", e.target.value)} className="h-12 w-full rounded-2xl border border-white/10 bg-stone-950/60 px-4 text-white outline-none ring-emerald-400/40 focus:ring-4">
                      {WEATHER_OPTIONS.map((option) => <option key={option}>{option}</option>)}
                    </select>
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-sm text-stone-300">メモ</span>
                  <textarea value={form.memo} onChange={(e) => updateForm("memo", e.target.value)} placeholder="例：風は弱め。遠くで車の音が少し入る。鳥の声は左奥から。" rows={4} className="w-full resize-none rounded-2xl border border-white/10 bg-stone-950/60 px-4 py-3 text-white outline-none ring-emerald-400/40 placeholder:text-stone-500 focus:ring-4" />
                </label>

                <div>
                  <div className="mb-2 flex items-center gap-2 text-sm text-stone-300"><Tag className="h-4 w-4" />タグ</div>
                  <div className="flex flex-wrap gap-2">
                    {FIELD_TAGS.map(({ label, icon: Icon }) => {
                      const active = selectedTagSet.has(label);
                      return (
                        <button key={label} onClick={() => toggleTag(label)} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-sm transition ${active ? "border-emerald-300 bg-emerald-300 text-stone-950" : "border-white/10 bg-white/5 text-stone-200 hover:bg-white/10"}`}>
                          <Icon className="h-3.5 w-3.5" />
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <section className="mt-5">
          <LeafletRecordingMap points={mapPoints} />
        </section>

        <section className="mt-5">
          <Card className="rounded-[2rem] border-white/10 bg-white/10 text-white shadow-2xl backdrop-blur">
            <CardContent className="p-4 sm:p-6">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <ListMusic className="h-5 w-5" />
                  <h2 className="text-xl font-semibold">録音一覧</h2>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button onClick={downloadMetadata} disabled={recordings.length === 0} variant="secondary" className="rounded-2xl bg-white/10 text-white hover:bg-white/20 disabled:opacity-40">
                    <Download className="mr-2 h-4 w-4" />
                    メモをCSV出力
                  </Button>
                  <Button onClick={clearAllRecordings} disabled={recordings.length === 0} variant="secondary" className="rounded-2xl bg-white/10 text-white hover:bg-red-500/30 disabled:opacity-40">
                    <Trash2 className="mr-2 h-4 w-4" />
                    全削除
                  </Button>
                </div>
              </div>

              {recordings.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-stone-950/40 p-8 text-center text-stone-300">まだ保存された録音はありません。録音後に「この録音を端末内に保存」を押すと、ここに並びます。</div>
              ) : (
                <div className="grid gap-3">
                  {recordings.map((item) => (
                    <div key={item.id} className="rounded-3xl border border-white/10 bg-stone-950/50 p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-semibold">{item.title}</h3>
                            <span className="rounded-full bg-white/10 px-2 py-1 text-xs text-stone-300">{formatTime(item.duration)}</span>
                          </div>
                          <div className="mt-1 text-sm text-stone-400">{formatDateTime(item.createdAt)} / {item.target} / {item.weather}{item.place ? ` / ${item.place}` : ""}</div>
                          {item.location && <div className="mt-1 text-xs text-stone-500">GPS: {item.location.lat.toFixed(5)}, {item.location.lng.toFixed(5)}</div>}
                          {item.memo && <p className="mt-3 text-sm leading-6 text-stone-300">{item.memo}</p>}
                          <div className="mt-3 flex flex-wrap gap-2">
                            {item.tags.map((tag) => <span key={tag} className="rounded-full bg-emerald-300/15 px-2.5 py-1 text-xs text-emerald-100">#{tag}</span>)}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <Button onClick={() => downloadRecording(item)} className="rounded-2xl bg-white text-stone-950 hover:bg-stone-200">
                            <Download className="mr-2 h-4 w-4" />
                            DL
                          </Button>
                          <Button onClick={() => deleteRecording(item.id)} variant="secondary" className="rounded-2xl bg-white/10 text-white hover:bg-red-500/30">
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <audio src={item.url} controls className="mt-4 w-full" />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        <footer className="mt-6 rounded-[2rem] border border-white/10 bg-white/5 p-4 text-xs leading-6 text-stone-400">
          実運用メモ：スマホで使う場合はHTTPS環境が必要です。録音データはIndexedDBで端末内に保存されるため、同じブラウザで開き直すと復元されます。iPhoneではストレージ容量やSafariの設定により、長期間放置したデータが消える可能性があります。大事な録音はDLボタンで音声ファイルを外部保存してください。
        </footer>
      </main>
    </div>
  );
}
