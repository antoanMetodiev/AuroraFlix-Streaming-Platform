import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { watchGuide } from "./watch-guide.ts";

const crawlers = {
  title: "Пълзящи",
  originalTitle: "Crawlers",
  releaseDate: "2026-09-24",
  genres: ["Ужаси", "Трилър"],
  cast: ["Matilda Lutz", "Гари Антъни Стенет", "Sam Lucas Smith", "Gregg Sulkin"],
};

describe("watchGuide (bg)", () => {
  it("asks the question people search and names the title, original, year, genres and cast", () => {
    const guide = watchGuide(crawlers, "movie", "bg");
    assert.equal(guide.heading, "Как да гледам Пълзящи онлайн?");
    assert.match(guide.text, /^Пълзящи \(Crawlers\) е филм от 2026 г\., жанр Ужаси и Трилър, с участието на Matilda Lutz, Гари Антъни Стенет и Sam Lucas Smith\./);
    assert.ok(!guide.text.includes("Gregg Sulkin"), "only the first three actors");
    assert.match(guide.text, /с БГ субтитри/);
    assert.ok(!guide.text.includes("БГ аудио"));
  });

  it("says БГ аудио when the title is dubbed", () => {
    assert.match(watchGuide({ ...crawlers, hasBgAudio: true }, "movie", "bg").text, /с БГ аудио \(български дублаж\) и БГ субтитри/);
  });

  it("leaves out what it doesn't know instead of writing empty bits", () => {
    const guide = watchGuide({ title: "Inception", originalTitle: "Inception", genres: [], cast: [] }, "movie", "bg");
    assert.match(guide.text, /^Inception е филм\. /);
    assert.ok(!guide.text.includes("()"));
    assert.ok(!guide.text.includes("undefined"));
    assert.ok(!guide.text.includes("null"));
  });

  it("mentions the seasons of a series", () => {
    assert.match(watchGuide({ ...crawlers, seasons: 3 }, "series", "bg").text, /е сериал от 2026 г\..*Всички 3 сезона и техните епизоди/);
    assert.match(watchGuide({ ...crawlers, seasons: 1 }, "series", "bg").text, /Всички епизоди от сезона/);
    assert.ok(!watchGuide({ ...crawlers, seasons: 3 }, "movie", "bg").text.includes("сезон"));
  });

  it("does not repeat a genre or an actor", () => {
    const text = watchGuide({ ...crawlers, genres: ["Драма", "Драма"], cast: ["A", "A"] }, "movie", "bg").text;
    assert.match(text, /жанр Драма, с участието на A\./);
  });
});

describe("watchGuide (en)", () => {
  it("has an English version for the English site", () => {
    const guide = watchGuide({ ...crawlers, title: "Crawlers", genres: ["Horror", "Thriller"], hasBgAudio: true }, "movie", "en");
    assert.equal(guide.heading, "How to watch Crawlers online?");
    assert.match(guide.text, /^Crawlers is a horror, thriller movie from 2026 starring Matilda Lutz, Гари Антъни Стенет and Sam Lucas Smith\./);
    assert.match(guide.text, /Bulgarian audio/);
  });
});
