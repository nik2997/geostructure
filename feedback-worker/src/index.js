// Stereonet 3D — обратная связь: POST JSON { text, contact, meta, files[] } → письмо автору.
import { EmailMessage } from "cloudflare:email";

const MAX_BODY = 6 * 1024 * 1024;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", ...CORS } });

const b64utf8 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const wrap76 = (s) => s.replace(/[\r\n\s]/g, "").replace(/.{1,76}/g, "$&\r\n");
const encHeader = (s) => "=?UTF-8?B?" + b64utf8(s) + "?=";
const safeName = (s) => String(s || "file").replace(/[\r\n"\\]/g, "_").slice(0, 120);
const safeType = (s) => (/^[\w.+-]+\/[\w.+-]+$/.test(s || "") ? s : "application/octet-stream");

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method !== "POST") return json({ ok: true, service: "feedback" });
    const len = Number(request.headers.get("Content-Length") || 0);
    if (len > MAX_BODY) return json({ ok: false, error: "too_large" }, 413);
    let data;
    try {
      const raw = await request.text();
      if (raw.length > MAX_BODY * 1.4) return json({ ok: false, error: "too_large" }, 413);
      data = JSON.parse(raw);
    } catch (e) {
      return json({ ok: false, error: "bad_json" }, 400);
    }
    const text = String(data.text || "").trim().slice(0, 20000);
    if (data.hp) return json({ ok: true }); // ловушка для ботов
    if (text.length < 3) return json({ ok: false, error: "empty" }, 400);
    const contact = String(data.contact || "").trim().slice(0, 200);
    const replyTo = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(contact) ? contact : "";
    const meta = String(data.meta || "").slice(0, 4000);
    const files = Array.isArray(data.files) ? data.files.slice(0, 8) : [];

    const to = env.FEEDBACK_TO;
    const from = env.FEEDBACK_FROM || "feedback@geostructure.app";
    if (!to) return json({ ok: false, error: "not_configured" }, 500);

    const country = (request.cf && request.cf.country) || "";
    const body =
      text + "\r\n\r\n" +
      "— — —\r\n" +
      (contact ? "Почта для ответа: " + contact + "\r\n" : "Почта для ответа: не указана\r\n") +
      (country ? "Страна: " + country + "\r\n" : "") +
      meta + "\r\n";
    const first = text.split(/\r?\n/)[0].slice(0, 70);
    const subject = "Stereonet 3D — отзыв: " + first + (first.length < text.length ? "…" : "");
    const boundary = "s3d-" + crypto.randomUUID();
    const id = "<" + crypto.randomUUID() + "@geostructure.app>";

    let mime =
      "From: " + encHeader("Stereonet 3D") + " <" + from + ">\r\n" +
      "To: <" + to + ">\r\n" +
      (replyTo ? "Reply-To: <" + replyTo + ">\r\n" : "") +
      "Subject: " + encHeader(subject) + "\r\n" +
      "Message-ID: " + id + "\r\n" +
      "Date: " + new Date().toUTCString() + "\r\n" +
      "MIME-Version: 1.0\r\n" +
      'Content-Type: multipart/mixed; boundary="' + boundary + '"\r\n\r\n' +
      "--" + boundary + "\r\n" +
      "Content-Type: text/plain; charset=UTF-8\r\n" +
      "Content-Transfer-Encoding: base64\r\n\r\n" +
      wrap76(b64utf8(body));
    for (const f of files) {
      const b64 = String((f && f.data) || "");
      if (!b64 || !/^[A-Za-z0-9+/=\s]+$/.test(b64)) continue;
      const name = safeName(f.name);
      mime +=
        "--" + boundary + "\r\n" +
        "Content-Type: " + safeType(f.type) + '; name="' + name + '"\r\n' +
        "Content-Transfer-Encoding: base64\r\n" +
        'Content-Disposition: attachment; filename="' + name + '"\r\n\r\n' +
        wrap76(b64);
    }
    mime += "--" + boundary + "--\r\n";

    try {
      await env.EMAIL.send(new EmailMessage(from, to, mime));
    } catch (e) {
      return json({ ok: false, error: "send_failed", detail: String(e && e.message || e).slice(0, 200) }, 502);
    }
    return json({ ok: true });
  },
};
