#!/usr/bin/env python3
"""Build the Bible packs in bibles/ from the eBible.org corpus.

Source: eBible.org "VPL" downloads, one verse per line ("GEN 1:1 In the beginning..."),
each in the translation's own verse numbering:

    https://ebible.org/Scriptures/<ebible id>_vpl.zip

Unzip each into <folder>/<ebible id>/ and run:

    python3 tools/build-bibles.py <folder>

Each pack is bibles/<id>.json:
  { id, abbr, name, lang, license, credit, books: [ { code, name, chapters: [[verse, ...], ...] } ] }
Verse text is copied as published (only spacing tidied and print marks such as the
KJV paragraph sign removed), so the licences' "unmodified" conditions are kept.
"""
import json, os, re, sys, unicodedata

EN = ["Genesis","Exodus","Leviticus","Numbers","Deuteronomy","Joshua","Judges","Ruth","1 Samuel","2 Samuel","1 Kings","2 Kings","1 Chronicles","2 Chronicles","Ezra","Nehemiah","Esther","Job","Psalms","Proverbs","Ecclesiastes","Song of Songs","Isaiah","Jeremiah","Lamentations","Ezekiel","Daniel","Hosea","Joel","Amos","Obadiah","Jonah","Micah","Nahum","Habakkuk","Zephaniah","Haggai","Zechariah","Malachi","Matthew","Mark","Luke","John","Acts","Romans","1 Corinthians","2 Corinthians","Galatians","Ephesians","Philippians","Colossians","1 Thessalonians","2 Thessalonians","1 Timothy","2 Timothy","Titus","Philemon","Hebrews","James","1 Peter","2 Peter","1 John","2 John","3 John","Jude","Revelation"]
YO = "Gẹnẹsisi|Eksodu|Lefitiku|Numeri|Deuteronomi|Joṣua|Onidajọ|Rutu|1 Samuẹli|2 Samuẹli|1 Ọba|2 Ọba|1 Kronika|2 Kronika|Esra|Nehemiah|Esteri|Jobu|Saamu|Òwe|Oniwaasu|Orin Solomoni|Isaiah|Jeremiah|Ẹkún Jeremiah|Esekiẹli|Daniẹli|Hosea|Joẹli|Amosi|Obadiah|Jona|Mika|Nahumu|Habakuku|Sefaniah|Hagai|Sekariah|Malaki|Matiu|Marku|Luku|Johanu|Ìṣe àwọn Aposteli|Romu|1 Kọrinti|2 Kọrinti|Galatia|Efesu|Filipi|Kolose|1 Tẹsalonika|2 Tẹsalonika|1 Timotiu|2 Timotiu|Titu|Filemoni|Heberu|Jakọbu|1 Peteru|2 Peteru|1 Johanu|2 Johanu|3 Johanu|Juda|Ìfihàn".split("|")
HA = "Farawa|Fitowa|Firistoci|Ƙidaya|Maimaitawar Shari’a|Yoshuwa|Mahukunta|Rut|1 Sama’ila|2 Sama’ila|1 Sarakuna|2 Sarakuna|1 Tarihi|2 Tarihi|Ezra|Nehemiya|Esta|Ayuba|Zabura|Karin Magana|Mai Hadishi|Waƙar Waƙoƙi|Ishaya|Irmiya|Makoki|Ezekiyel|Daniyel|Hosiya|Yowel|Amos|Obadiya|Yunana|Mika|Nahum|Habakkuk|Zefaniya|Haggai|Zakariya|Malaki|Mattiyu|Markus|Luka|Yohanna|Ayyukan Manzanni|Romawa|1 Korintiyawa|2 Korintiyawa|Galatiyawa|Afisawa|Filibbiyawa|Kolossiyawa|1 Tessalonikawa|2 Tessalonikawa|1 Timoti|2 Timoti|Titus|Filemon|Ibraniyawa|Yaƙub|1 Bitrus|2 Bitrus|1 Yohanna|2 Yohanna|3 Yohanna|Yahuda|Ru’uya ta Yohanna".split("|")
IG = "Jenesis|Ọpụpụ|Levitikọs|Ọnụọgụgụ|Diuteronomi|Joshua|Ndị Ikpe|Rut|1 Samuel|2 Samuel|1 Ndị Eze|2 Ndị Eze|1 Ihe E Mere|2 Ihe E Mere|Ezra|Nehemaya|Esta|Job|Abụ Ọma|Ilu|Ekiliziastis|Abụ nke Abụ|Aịzaya|Jeremaya|Abụ Akwa|Izikiel|Daniel|Hosiya|Juel|Emọs|Ọbadaya|Jona|Maika|Nehum|Habakuk|Zefanaya|Hegai|Zekaraya|Malakaị|Matiu|Mak|Luk|Jọn|Ọrụ Ndị Ozi|Ndị Rom|1 Ndị Kọrint|2 Ndị Kọrint|Ndị Galeshịa|Ndị Efesọs|Ndị Filipai|Ndị Kọlọsị|1 Ndị Tesalonaịka|2 Ndị Tesalonaịka|1 Timoti|2 Timoti|Taịtọs|Fịlịmọn|Ndị Hibru|Jemis|1 Pita|2 Pita|1 Jọn|2 Jọn|3 Jọn|Jud|Mkpughe".split("|")
FR = "Genèse|Exode|Lévitique|Nombres|Deutéronome|Josué|Juges|Ruth|1 Samuel|2 Samuel|1 Rois|2 Rois|1 Chroniques|2 Chroniques|Esdras|Néhémie|Esther|Job|Psaumes|Proverbes|Ecclésiaste|Cantique|Ésaïe|Jérémie|Lamentations|Ézékiel|Daniel|Osée|Joël|Amos|Abdias|Jonas|Michée|Nahum|Habacuc|Sophonie|Aggée|Zacharie|Malachie|Matthieu|Marc|Luc|Jean|Actes|Romains|1 Corinthiens|2 Corinthiens|Galates|Éphésiens|Philippiens|Colossiens|1 Thessaloniciens|2 Thessaloniciens|1 Timothée|2 Timothée|Tite|Philémon|Hébreux|Jacques|1 Pierre|2 Pierre|1 Jean|2 Jean|3 Jean|Jude|Apocalypse".split("|")

PD = "Public domain"
BY_SA = "CC BY-SA 4.0"
BIBLICA = "Used under CC BY-SA 4.0. Free at open.bible. Biblica® is a trademark of Biblica, Inc."
PACKS = [
  # id, file, abbr, name, lang, names, license, credit (shown on screen where a licence asks)
  ("kjv", "eng-kjv2006", "KJV", "King James Version", "en", EN, PD, ""),
  ("bsb", "engbsb", "BSB", "Berean Standard Bible", "en", EN, PD, ""),
  ("web", "engwebp", "WEB", "World English Bible", "en", EN, PD, ""),
  ("bbe", "engBBE", "BBE", "Bible in Basic English", "en", EN, PD, ""),
  ("lsv", "englsv", "LSV", "Literal Standard Version", "en", EN, BY_SA, "LSV © 2020 Covenant Press, CC BY-SA 4.0"),
  ("fbv", "engfbv", "FBV", "Free Bible Version", "en", EN, BY_SA, "FBV © 2018 Dr. Jonathan Gallagher, CC BY-SA 4.0"),
  ("ylt", "engylt", "YLT", "Young's Literal Translation", "en", EN, PD, ""),
  ("dby", "engDBY", "DBY", "Darby Translation", "en", EN, PD, ""),
  ("wbs", "engwebster", "WBS", "Noah Webster Bible", "en", EN, PD, ""),
  ("oycb", "yor", "OYCB", "Bíbélì Mímọ́ ní Èdè Yorùbá Òde-Òní (Biblica® Open Yoruba Contemporary Bible)", "yo", YO, BY_SA,
     "Biblica® Open Yoruba Contemporary Bible™ © 2009, 2017 Biblica, Inc. " + BIBLICA),
  ("ohcb", "hausa", "OHCB", "Littafi Mai Tsarki (Biblica® Open Hausa Contemporary Bible)", "ha", HA, BY_SA,
     "Biblica® Open Hausa Contemporary Bible™ © 2009, 2020 Biblica, Inc. " + BIBLICA),
  ("oicb", "ibo", "OICB", "Baịbụl Nsọ (Biblica® Open Igbo Contemporary Bible)", "ig", IG, BY_SA,
     "Biblica® Open Igbo Contemporary Bible™ © 2020 Biblica, Inc. " + BIBLICA),
  ("lsg", "fraLSG", "LSG", "Louis Segond 1910", "fr", FR, PD, ""),
]

# Public-domain English texts mark words the translators supplied with [brackets] (printed in italics
# in a Bible). On a screen the brackets get in the way, so they are dropped for these texts only.
DROP_BRACKETS = {"kjv", "wbs", "ylt", "dby", "bbe"}
CODES = "GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV".split()

# VPL files use older three-letter codes for some books.
VPL = {"SOL": "SNG", "EZE": "EZK", "JOE": "JOL", "NAH": "NAM", "MAR": "MRK", "JOH": "JHN", "PHI": "PHP",
       "JAM": "JAS", "1JO": "1JN", "2JO": "2JN", "3JO": "3JN"}

def tidy(t, pid):
    t = unicodedata.normalize("NFC", t)
    t = t.replace("¶", "").replace("\u2006", " ").replace("\xa0", " ").replace("*", "")
    t = t.replace(" || ", "\n")                     # LSV poetry line breaks
    if pid in DROP_BRACKETS: t = t.replace("[", "").replace("]", "")
    t = re.sub(r"[ \t]+", " ", t).strip()
    return t

def main(src):
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "bibles")
    catalogue = []
    for pid, eid, abbr, name, lang, names, lic, credit in PACKS:
        folder = os.path.join(src, eid)
        f = [x for x in os.listdir(folder) if x.endswith("_vpl.txt")][0]
        books = {c: [] for c in CODES}
        for line in open(os.path.join(folder, f), encoding="utf-8-sig"):
            m = re.match(r"^([1-4A-Z]{3}) (\d+):(\d+) (.*)$", line.rstrip("\n"))
            if not m: continue
            b = VPL.get(m.group(1), m.group(1))
            if b not in books: continue
            c, v, txt = int(m.group(2)), int(m.group(3)), m.group(4)
            chs = books[b]
            while len(chs) < c: chs.append([])
            vs = chs[c - 1]
            while len(vs) < v: vs.append("")
            vs[v - 1] = tidy(txt, pid)
        pack = {"id": pid, "abbr": abbr, "name": name, "lang": lang, "license": lic, "credit": credit,
                "source": "eBible.org (" + eid + ")",
                "books": [{"code": c, "name": names[k], "chapters": books[c]} for k, c in enumerate(CODES)]}
        verses = sum(1 for b in pack["books"] for ch in b["chapters"] for v in ch if v)
        data = json.dumps(pack, ensure_ascii=False, separators=(",", ":"))
        open(os.path.join(out_dir, pid + ".json"), "w", encoding="utf-8").write(data)
        size = len(data.encode("utf-8"))
        catalogue.append({"id": pid, "abbr": abbr, "name": name, "lang": lang, "license": lic,
                          "credit": credit, "file": pid + ".json", "bytes": size})
        print(f"{abbr:5} {size/1e6:5.1f} MB  {verses} verses")
    json.dump({"bibles": catalogue}, open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8"),
              ensure_ascii=False, indent=1)

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
