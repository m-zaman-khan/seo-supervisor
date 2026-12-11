# Write mode

Write a new page, post or section that people find in search and trust when they read it. It follows the brief, the owner's facts and the plain language rule (CONTENT-13).

It runs only when the owner asks: "write a page about…", "write the post from this brief". You do the writing yourself. There's no API, and no script writes the text. The result is a draft for the owner; you never publish it.

## Start from a brief

- **A brief exists** in `seo-audit/briefs/<slug>.md`: use it, and keep to its intent, target phrase, outline, questions and internal links.
- **No brief yet:** make one first, in brief mode (`/seo-brief`, "The content brief" in `strategy.md`), and get the owner's OK on the intent and the outline before you write, in the question box: the page's one question, its headings, and "Write it", "Change the outline" or "Not now". A page without a brief guesses what the searcher wants.
- **A page on the site already answers it:** say which, as the brief checks first. Offer to improve that page (`/seo-rewrite`) unless the owner still wants a new one, since two pages on one search split each other's chances (INTENT-02).

## Read the voice first

As in `rewrite.md`: learn how the brand speaks from its style guide, or from its own pages and the reviews it shows. Write in that voice: "we" or the company name, formal or casual, UK or US spelling, the words it always or never uses.

## Facts come from the owner

- Use only facts from the site, the owner, or sources you name on the page. Never invent a number, a price, a review, a quote, a person, a credential or a result.
- Where a fact is missing, write a visible `[owner: …]` placeholder that says exactly what's needed: `[owner: how many boilers you serviced last year]`.
- Never make up an author. Google calls fabricated authors "a form of deception" (CONTENT-11). Use the byline the owner gives you (BLOG-04).
- **The commodity test:** could a model have written this page without the owner? If it could, it adds nothing the ranking pages don't. Ask the owner for what only they know (their tests, numbers, photos, cases), as "What's new here" in the brief says, before you call it finished.

## Write it

Write in this order, as SKILL.md's plain language section says:
1. **Substance:** the owner's facts, tests, numbers and photos, with `[owner: …]` where one is missing. Name the sources and list them on the page (BLOG-08).
2. **Answer first,** in the searcher's words, in the opening paragraph (CONTENT-06). Put the target phrase in the title, the H1, the first paragraph, one H2 and the description, where it reads naturally (CONTENT-03).
3. **Cut** preambles, filler, stock phrases, "In conclusion" endings, and habitual "not only… but also" and lists of three.
4. **Be specific:** a number, a date, a place or a name instead of a general claim. For a review or a guide, say how the work was done, as BLOG-08's "how" asks.
5. **Plain words:** short sentences, common words, verbs over "-ion" nouns, one idea per paragraph. A short sentence where it reads naturally, never to hit a count.

Also:
- Every section helps answer the page's one question, the brief's intent. If a section answers another question, link to the page that covers it, or tell the owner it needs a page of its own.
- Headings say what each section holds: never "Introduction" or "Conclusion".
- A list only for a list or steps.
- Internal links from the brief, each to a page that exists: the hub, a page where the reader can act, and related pages. As many as help the reader, in sentences, with no set number.
- No em or en dashes (`—`, `–`): a full stop, a comma or brackets, and "to" for ranges.
- Topics that need extra care (health, money, safety, legal): a named writer or reviewer who knows the topic, primary sources and a review date (BLOG-08, CONTENT-07).
- Other languages: only with the owner's yes, as the writing notes are English only.

Then write the title (META-01) and the meta description (META-02): true to the page, in the searcher's words, unique on the site. If the page needs images, give each the alt text it needs and say what photo the owner should supply.

## Check it before the owner sees it

Save the draft, then run `node <skill-dir>/scripts/content-scan.mjs --md seo-audit/drafts --draft --out seo-audit/drafts/scan.json`. Read its `writingNotes` for the draft and its findings, and fix every one: long sentences and paragraphs, stock phrases, tone words, formal or noun-heavy wording, dashes, placeholder text and any banned or unconfirmed claim the owner's profile names. Re-run it until the draft has nothing left except `[owner: …]` placeholders.

## The draft

Save it as `seo-audit/drafts/<slug>.md`, with front matter:

```markdown
---
title: "The page title"
description: "The meta description"
slug: the-page-slug
target: the target phrase
brief: seo-audit/briefs/the-page-slug.md
---
```

Then the page in Markdown: the H1, the sections, the links and a sources list.

Finish with:
- the draft's path, its title and its description;
- every `[owner: …]` the page still needs, as a list;
- the links to add on older pages once it's live, from the brief: each page, the sentence and the anchor;
- how it goes live: the owner publishes it, or, when the site's content lives in this project, fix mode adds it once the owner says yes (fix steps 3 to 4 for a CMS). Never publish it yourself.
