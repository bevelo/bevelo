import { describe, expect, it } from "vite-plus/test";
import { formatISODate } from "../src/format";
import { type ReadDateWordsOptions, readDateWords } from "../src/words";

const today = { year: 2026, month: 12, day: 31 }; // a Thursday

/** The reading as text: "2027-01-01 15:00 [明天|下午3点]". */
function read(text: string, options: Partial<ReadDateWordsOptions> = {}): string {
  const { date, repeat, spans, time } = readDateWords(text, { today, ...options });
  const clock =
    time && `${String(time.hour).padStart(2, "0")}:${String(time.minute).padStart(2, "0")}`;
  const rule = repeat && Object.values(repeat).join(" ");
  return [rule, date && formatISODate(date), clock, `[${spans.map((span) => span.text).join("|")}]`]
    .filter(Boolean)
    .join(" ");
}

describe("date.words: Chinese, which has no spaces", () => {
  it.each([
    ["明天下午3点交稿", "2027-01-01 15:00 [明天|下午3点]"],
    ["后天上午九点半给客户打电话", "2027-01-02 09:30 [后天|上午九点半]"],
    ["大后天十二点", "2027-01-03 12:00 [大后天|十二点]"],
    ["今晚8点看演出", "2026-12-31 20:00 [今晚|8点]"],
    ["凌晨12点发布", "00:00 [凌晨12点]"],
    ["中午1点吃饭", "13:00 [中午1点]"],
    ["下周三交周报", "2027-01-06 [下周三]"],
    ["下下周一复盘", "2027-01-11 [下下周一]"],
    ["周四开会", "2027-01-07 [周四]"],
    ["这周日去爬山", "2027-01-03 [这周日]"],
    ["1月5日体检", "2027-01-05 [1月5日]"],
    ["2028年2月29日", "2028-02-29 [2028年2月29日]"],
    ["12月31日前台值班", "2026-12-31 [12月31日]"],
    ["3天后续费", "2027-01-03 [3天后]"],
  ])("%s", (text, expected) => expect(read(text)).toBe(expected));

  it.each([
    "整理今天的会议纪要",
    "提3点建议",
    "回顾上周三的会",
    "写周日报告模板",
    "3点到5点的安排",
    "每周一开例会",
    "比分是3:2",
    "2月30日",
    "下午25点",
  ])("%s is only text", (text) => expect(read(text)).toBe("[]"));
});

describe("date.words: English", () => {
  it.each([
    ["Send the draft tomorrow at 3pm", "2027-01-01 15:00 [tomorrow|at 3pm]"],
    ["Call Sam by Friday about rent", "2027-01-01 [by Friday]"],
    ["next monday plan the week", "2027-01-04 [next monday]"],
    ["Renew passport Jan 5", "2027-01-05 [Jan 5]"],
    ["Standup mon 9:30", "2027-01-04 09:30 [mon|9:30]"],
    ["Dinner tonight 8:00", "2026-12-31 20:00 [tonight|8:00]"],
    ["Release 2027-03-01", "2027-03-01 [2027-03-01]"],
    ["Wake up 12am", "00:00 [12am]"],
  ])("%s", (text, expected) => expect(read(text)).toBe(expected));

  it.each([
    "Review today's notes",
    "Sat down with Tom",
    "The sun is up early",
    "Read ISO 8601-12-1 notes",
    "Room 13pm",
  ])("%s is only text", (text) => expect(read(text)).toBe("[]"));
});

it("reads a repeat only when the host can repeat", () => {
  const repeats = true;
  expect(read("每周一早上9点汇总 issue", { repeats })).toBe("week 1 09:00 [每周一|早上9点]");
  expect(read("每个工作日检查构建", { repeats })).toBe("weekday [每个工作日]");
  expect(read("每月5号对账", { repeats })).toBe("month 5 [每月5号]");
  expect(read("每月45号对账", { repeats })).toBe("[]");
  expect(read("Check the build every day at 9am", { repeats })).toBe("day 09:00 [every day|at 9am]");
  expect(read("Plan every friday", { repeats })).toBe("week 5 [every friday]");
});

it("leaves the words the host keeps and the parts it has read", () => {
  expect(read("明天会更好，后天见", { skip: (words) => words === "明天" })).toBe("2027-01-02 [后天]");
  expect(read("Ship it mon !high")).toBe("[]");
  expect(read("Ship it mon !high", { taken: [{ start: 12, end: 17 }] })).toBe("2027-01-04 [mon]");
  expect(read("@friday tomorrow", { taken: [{ start: 0, end: 7 }] })).toBe("2027-01-01 [tomorrow]");
});

it("spans always hold the words they name, in order and apart", () => {
  const words = ["明天", "下午3点", "交稿", "每天", "report", "friday", "9:30", "周三", "的", "，", " ", "🎉"];
  let seed = 7;
  const next = (size: number) => (seed = (seed * 48271) % 2147483647) % size;
  for (let round = 0; round < 2000; round += 1) {
    const text = Array.from({ length: 1 + next(6) }, () => words[next(words.length)]).join("");
    const { date, repeat, spans, time } = readDateWords(text, { today, repeats: next(2) === 0 });
    let from = 0;
    for (const span of spans) {
      expect(span.start).toBeGreaterThanOrEqual(from);
      expect(text.slice(span.start, span.end)).toBe(span.text);
      from = span.end;
    }
    expect(spans).toHaveLength([date, repeat, time].filter(Boolean).length);
  }
});
