import crypto from "node:crypto";
import ExcelJS from "exceljs";
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { QUESTIONS } from "@/lib/survey";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PINK = "FFB0245F";
const LIGHT = "FFFBE9F0";
const TZ = "Indian/Reunion";

const sha = (s) => crypto.createHash("sha256").update(s).digest();
const date = (v) =>
  v ? new Date(v).toLocaleString("fr-FR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" }) : "";

// Code technique -> libellé lisible ; code inconnu (ancienne migration) affiché tel quel
function label(name, code) {
  const opts = QUESTIONS[name].options;
  return opts?.find(([v]) => v === code)?.[1] ?? code;
}
const human = (name, v) => (Array.isArray(v) ? v.map((c) => label(name, c)).join(", ") : QUESTIONS[name].type === "text" ? v : label(name, v));

async function fetchAll(supabase, table, columns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.code ?? ""} ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

function header(row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: PINK } };
  row.alignment = { vertical: "middle", wrapText: true };
}

function table(ws, columns, rows) {
  ws.columns = columns;
  header(ws.getRow(1));
  rows.forEach((r, i) => {
    const row = ws.addRow(r);
    row.alignment = { vertical: "top", wrapText: true };
    if (i % 2) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT } };
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: "A1", to: { row: 1, column: columns.length } };
}

function summary(ws, responses, contacts) {
  ws.getColumn(1).width = 46;
  ws.getColumn(2).width = 12;
  ws.getColumn(3).width = 12;
  ws.getColumn(4).width = 24;

  const title = ws.addRow(["Peemente · Synthèse du questionnaire"]);
  title.font = { bold: true, size: 16, color: { argb: PINK } };
  ws.addRow([`Export du ${date(new Date())}`]).font = { italic: true, color: { argb: "FF777777" } };
  ws.addRow([]);

  const n = responses.length;
  const consented = contacts.filter((c) => c.notification_consent).length;
  for (const [k, v] of [
    ["Avis reçus", n],
    ["Avis avec e-mail", responses.filter((r) => r.email).length],
    ["Contacts (liste d'attente)", contacts.length],
    ["Contacts ayant accepté d'être prévenus", consented],
  ]) {
    const row = ws.addRow([k, v]);
    row.getCell(1).font = { bold: true };
    row.getCell(2).fill = { type: "pattern", pattern: "solid", fgColor: { argb: LIGHT } };
  }

  for (const [name, q] of Object.entries(QUESTIONS)) {
    if (q.type === "text") continue;
    ws.addRow([]);
    const h = ws.addRow([q.label, "Réponses", "%", ""]);
    header(h);
    const counts = new Map(q.options.map(([v]) => [v, 0]));
    for (const r of responses) for (const v of [].concat(r[name])) counts.set(v, (counts.get(v) || 0) + 1);
    [...counts].sort((a, b) => b[1] - a[1]).forEach(([code, c], i) => {
      const pct = n ? c / n : 0; // choix multiples : % des répondants, total > 100 %
      const row = ws.addRow([label(name, code), c, pct, "█".repeat(Math.round(pct * 20))]);
      row.getCell(3).numFmt = "0%";
      row.getCell(4).font = { color: { argb: PINK } };
      if (i === 0 && c) row.font = { bold: true };
    });
  }
}

export async function POST(request) {
  const { EXPORT_PASSWORD, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!EXPORT_PASSWORD) {
    return NextResponse.json({ error: "EXPORT_PASSWORD absent : redéploie le site après l'avoir ajouté." }, { status: 500 });
  }
  const { password } = await request.json().catch(() => ({}));
  if (typeof password !== "string" || !crypto.timingSafeEqual(sha(password), sha(EXPORT_PASSWORD))) {
    await new Promise((r) => setTimeout(r, 1000)); // ralentit le brute force
    return NextResponse.json({ error: "Mot de passe incorrect." }, { status: 401 });
  }
  // Authentifié : on peut détailler la cause sans risque
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json({ error: "SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY absent." }, { status: 500 });
  }

  try {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const [responses, contacts] = await Promise.all([
      fetchAll(supabase, "survey_responses", "*"),
      fetchAll(supabase, "launch_contacts", "*"),
    ]);

    const wb = new ExcelJS.Workbook();
    summary(wb.addWorksheet("Synthèse"), responses, contacts);

    table(
      wb.addWorksheet("E-mails"),
      [
        { header: "E-mail", width: 40 },
        { header: "Accepte d'être prévenu", width: 24 },
        { header: "Date d'inscription", width: 20 },
      ],
      contacts.map((c) => [c.email, c.notification_consent ? "Oui" : "Non", date(c.created_at)])
    );

    const names = Object.keys(QUESTIONS);
    table(
      wb.addWorksheet("Avis"),
      [
        { header: "Date", width: 18 },
        { header: "E-mail", width: 32 },
        ...names.map((n) => ({
          header: QUESTIONS[n].label,
          width: QUESTIONS[n].type === "text" ? 50 : 28,
        })),
      ],
      responses.map((r) => [date(r.updated_at || r.created_at), r.email || "(anonyme)", ...names.map((n) => human(n, r[n]))])
    );

    const buf = await wb.xlsx.writeBuffer();
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="peemente-export-${new Date().toISOString().slice(0, 10)}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Export error:", error?.message);
    return NextResponse.json({ error: `Échec de l'export (${error?.message})` }, { status: 500 });
  }
}
