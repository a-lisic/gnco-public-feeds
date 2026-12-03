export const books = "Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|Samuel|Kings|Chronicles|Ezra|Nehemiah|Esther|Job|Psalms?|Proverbs|Ecclesiastes|Song of (?:Solomon|Songs)|Isaiah|Jeremiah|Lamentations|Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|Malachi|Matthew|Mark|Luke|John|Acts|Romans|Corinthians|Galatians|Ephesians|Philippians|Colossians|Thessalonians|Timothy|Titus|Philemon|Hebrews|James|Peter|Jude|Revelation";

export function isReferenceLabel(value: string): boolean {
  const range = String.raw`(?:[–-]\d+(?::\d+)?[a-z]?)?`;
  const translation = "NKJV|KJV|NLT|NIV|ESV|NASB|CSB|HCSB|NRSV|NRSVUE|RSV|ASV|AMP|AMPC|TPT|MSG|NET|YLT|GNT|CEV|WEB|ERV|BSB|LSB";
  return new RegExp(`^(?:[1-3] ?|I{1,3} )?(?:${books}) \\d+(?::\\d+[a-z]?)?${range}(?:,\\s*\\d+[a-z]?${range})*(?:\\s+(?:\\((?:${translation})\\)|(?:${translation})))?$`, "i").test(value);
}
