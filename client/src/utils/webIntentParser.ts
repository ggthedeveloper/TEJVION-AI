/**
 * TEJVION Action & Intent Parser (J.A.R.V.I.S. Conversational Matrix)
 * Accurately parses user voice and text commands for Mac applications, Mac folders,
 * YouTube topics, web searches, and websites, generating natural human dialogue.
 */

export type CommandActionType = "browser_tab" | "mac_app" | "mac_folder";

export interface ParsedActionIntent {
  isAction: boolean;
  type?: CommandActionType;
  // Browser Tab Navigation
  url?: string;
  topic?: string;
  platform?: "youtube" | "google" | "github" | "wikipedia" | "direct" | "generic";
  // Mac App
  appName?: string;
  // Mac Folder
  folderName?: string;
  label?: string;
  description: string;
}

// Backwards compatibility alias
export type ParsedWebIntent = ParsedActionIntent & {
  isNavigation: boolean;
};

/**
 * Strips conversational filler, wake words, and polite framing
 */
export function cleanUserVoiceText(raw: string): string {
  let text = raw.trim();

  // Strip leading wake words: "hey tej", "jarvis", "tejvion", "computer", "assistant"
  text = text.replace(/^(hey\s+|ok\s+|okay\s+|hi\s+)?(tej|jarvis|tejvion|computer|assistant)[,\s:]*/i, "");

  // Strip polite framing: "please", "can you", "could you", "would you like to", "i want you to", "help me"
  text = text.replace(/^(please\s+|can\s+you\s+(please\s+)?|could\s+you\s+(please\s+)?|would\s+you\s+|i\s+want\s+you\s+to\s+|help\s+me\s+(to\s+)?)/i, "");

  // Clean trailing punctuation
  text = text.replace(/[?.!]+$/, "").trim();

  return text;
}

// Known Mac Apps for instant high-confidence matching
const KNOWN_APP_KEYWORDS: Record<string, string> = {
  vscode: "Visual Studio Code",
  "vs code": "Visual Studio Code",
  "visual studio code": "Visual Studio Code",
  code: "Visual Studio Code",
  terminal: "Terminal",
  "mac terminal": "Terminal",
  notes: "Notes",
  calculator: "Calculator",
  calc: "Calculator",
  spotify: "Spotify",
  finder: "Finder",
  slack: "Slack",
  "system settings": "System Settings",
  settings: "System Settings",
  preferences: "System Settings",
  calendar: "Calendar",
  reminders: "Reminders",
  music: "Music",
  maps: "Maps",
  photos: "Photos",
  messages: "Messages",
  facetime: "FaceTime",
  preview: "Preview",
  keynote: "Keynote",
  pages: "Pages",
  numbers: "Numbers",
  xcode: "Xcode",
  "activity monitor": "Activity Monitor",
  "disk utility": "Disk Utility",
  textedit: "TextEdit",
  utm: "UTM",
  chatgpt: "ChatGPT",
  whatsapp: "WhatsApp",
  canva: "Canva",
  antigravity: "Antigravity",
  goodnotes: "Goodnotes",
  docker: "Docker",
  cursor: "Cursor",
  discord: "Discord",
  obsidian: "Obsidian",
  raycast: "Raycast",
  iterm: "iTerm",
  postman: "Postman",
  figma: "Figma",
};

/**
 * Parses user input for Mac apps, Mac folders, or Web/YouTube navigation
 */
export function parseActionIntent(input: string): ParsedActionIntent {
  if (!input || typeof input !== "string") {
    return { isAction: false, description: "" };
  }

  const cleaned = cleanUserVoiceText(input);
  if (!cleaned) {
    return { isAction: false, description: "" };
  }

  const lower = cleaned.toLowerCase();

  // 1. Explicit Direct URL (http:// or https://)
  const directUrlMatch = cleaned.match(/https?:\/\/[^\s]+/i);
  if (directUrlMatch && directUrlMatch[0]) {
    return {
      isAction: true,
      type: "browser_tab",
      url: directUrlMatch[0],
      platform: "direct",
      description: directUrlMatch[0],
    };
  }

  // 2. Mac Folder Detection (e.g. "open downloads folder", "open my desktop", "open documents")
  const isFolderRequest =
    /\b(folder|directory)\b/i.test(lower) ||
    /^(open\s+)?(downloads|desktop|documents|applications|my folder)$/i.test(lower) ||
    /^(open\s+my\s+)(downloads|desktop|documents)$/i.test(lower);

  if (isFolderRequest) {
    let folderTarget = "";
    if (lower.includes("download")) folderTarget = "downloads";
    else if (lower.includes("desktop")) folderTarget = "desktop";
    else if (lower.includes("document")) folderTarget = "documents";
    else if (lower.includes("application") || lower.includes("apps")) folderTarget = "applications";
    else if (lower.includes("music")) folderTarget = "music";
    else if (lower.includes("picture") || lower.includes("photo")) folderTarget = "pictures";
    else if (lower.includes("movie") || lower.includes("video")) folderTarget = "movies";
    else {
      const match = cleaned.match(/(?:open\s+(?:the\s+|my\s+)?folder\s+|open\s+folder\s+:?\s*)(.+)$/i);
      if (match && match[1]) folderTarget = match[1].trim();
    }

    if (folderTarget) {
      const label = folderTarget.charAt(0).toUpperCase() + folderTarget.slice(1);
      return {
        isAction: true,
        type: "mac_folder",
        folderName: folderTarget,
        label,
        description: `${label} folder`,
      };
    }
  }

  // 3. Mac App Detection (e.g. "open vs code", "open terminal", "open notes", "open calculator", "open app xcode")
  // Check known app keywords
  for (const [kw, canonicalName] of Object.entries(KNOWN_APP_KEYWORDS)) {
    const regex = new RegExp(`^(?:open|launch)\\s+(?:app\\s+|the\\s+app\\s+|the\\s+)?${kw}$`, "i");
    if (regex.test(lower) || lower === kw || lower === `open ${kw}`) {
      return {
        isAction: true,
        type: "mac_app",
        appName: canonicalName,
        description: canonicalName,
      };
    }
  }

  // Check explicit "open app <name>", "launch app <name>", "open <name> app", or "launch <name>"
  const explicitAppMatch =
    cleaned.match(/^(?:open\s+app|launch\s+app|launch)\s+([a-zA-Z0-9\s._-]+)$/i) ||
    cleaned.match(/^(?:open|launch)\s+([a-zA-Z0-9\s._-]+?)\s+app$/i);
  if (explicitAppMatch && explicitAppMatch[1]) {
    const target = explicitAppMatch[1].trim();
    const canonicalName = KNOWN_APP_KEYWORDS[target.toLowerCase()] || target;
    return {
      isAction: true,
      type: "mac_app",
      appName: canonicalName,
      description: canonicalName,
    };
  }

  // 4. Chrome / Browser Tab or Web / YouTube Navigation
  // Check Chrome new tab command specifically
  if (
    /^(open\s+)?(chrome\s+new\s+tab|new\s+tab|chrome\s+tab|browser\s+tab)$/i.test(lower) ||
    lower === "open chrome" ||
    lower === "chrome"
  ) {
    return {
      isAction: true,
      type: "browser_tab",
      url: "https://www.google.com",
      platform: "google",
      description: "Google Chrome new tab",
    };
  }

  // 5. YouTube Patterns (including speech typo variants: youtuvbr, youtub, yt)
  const isYouTubeMention =
    /\b(youtube|youtuvbr|youtub|yt)\b/i.test(lower) ||
    lower.startsWith("play ") ||
    lower.startsWith("watch ");

  if (isYouTubeMention) {
    let query = "";

    const ytPlayMatch = cleaned.match(/(?:play|watch|listen\s+to)\s+(.+?)\s+(?:on|in)\s+(?:youtube|youtuvbr|youtub|yt)$/i);
    const ytSearchOnMatch = cleaned.match(/(?:search|find|look\s+up)\s+(.+?)\s+(?:on|in)\s+(?:youtube|youtuvbr|youtub|yt)$/i);
    const ytSearchMatch = cleaned.match(/(?:search\s+(?:on\s+)?(?:youtube|youtuvbr|youtub|yt)\s+(?:for\s+)?|youtube\s+search\s+(?:for\s+)?|youtube:\s*)(.+)$/i);
    const ytOpenMatch = cleaned.match(/(?:open\s+)?(?:youtube|youtuvbr|youtub|yt)\s+(?:and\s+search\s+(?:for\s+)?|for\s+|search\s+)?(.+)$/i);
    const playMediaMatch = cleaned.match(/^play\s+(.+)$/i);

    if (ytPlayMatch && ytPlayMatch[1]) query = ytPlayMatch[1].trim();
    else if (ytSearchOnMatch && ytSearchOnMatch[1]) query = ytSearchOnMatch[1].trim();
    else if (ytSearchMatch && ytSearchMatch[1]) query = ytSearchMatch[1].trim();
    else if (ytOpenMatch && ytOpenMatch[1]) {
      const candidate = ytOpenMatch[1].trim();
      if (candidate.toLowerCase() !== "com" && candidate.toLowerCase() !== ".com") {
        query = candidate.replace(/^\.com\s*/i, "").trim();
      }
    } else if (playMediaMatch && playMediaMatch[1]) {
      query = playMediaMatch[1].trim();
    }

    query = query
      .replace(/^(and\s+search\s+for|search\s+for|for|and\s+play|play|search)\s+/i, "")
      .replace(/\s+(on|in)\s+(youtube|youtuvbr|youtub|yt)$/i, "")
      .trim();

    if (query) {
      return {
        isAction: true,
        type: "browser_tab",
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
        topic: query,
        platform: "youtube",
        description: `YouTube for "${query}"`,
      };
    }

    if (
      /^(open\s+)?(youtube|youtuvbr|youtub|yt)(\.com)?$/i.test(lower) ||
      lower === "youtube" ||
      lower === "youtuvbr"
    ) {
      return {
        isAction: true,
        type: "browser_tab",
        url: "https://www.youtube.com",
        platform: "youtube",
        description: "YouTube",
      };
    }
  }

  // 6. Web & Google Search Patterns
  const isWebSearchMention =
    /^(search|find|look\s+up|google)\b/i.test(lower) ||
    lower.includes("on the web") ||
    lower.includes("on google") ||
    lower.includes("on internet") ||
    lower.startsWith("browse ") ||
    lower.startsWith("web search") ||
    lower.startsWith("google search") ||
    lower.startsWith("open web") ||
    lower.startsWith("open browser") ||
    lower.startsWith("open google") ||
    lower === "google" ||
    lower === "web";

  if (isWebSearchMention) {
    let query = "";

    const webSearchMatch = cleaned.match(/(?:search\s+(?:the\s+|on\s+(?:the\s+)?)?web\s+(?:for\s+)?|web\s+search\s+(?:for\s+|:\s*)?)(.+)$/i);
    const googleSearchMatch = cleaned.match(/(?:search\s+(?:on\s+)?google\s+(?:for\s+)?|google\s+search\s+(?:for\s+|:\s*)?|google:\s*)(.+)$/i);
    const searchOnWebMatch = cleaned.match(/(?:search|find|look\s+up)\s+(.+?)\s+(?:on|in)\s+(?:the\s+)?(?:web|google|internet)$/i);
    const openAndSearchMatch = cleaned.match(/(?:open\s+)?(?:google|web|browser|chrome)\s+(?:and\s+search\s+(?:for\s+)?|for\s+|search\s+)(.+)$/i);
    const bareGoogleMatch = cleaned.match(/^google\s+(.+)$/i);
    const searchTopicMatch = cleaned.match(/^(?:search\s+topic\s+(?:for\s+|:\s*)?|search\s+for\s+|search\s+)(.+)$/i);
    const browseMatch = cleaned.match(/^browse\s+(.+)$/i);

    if (webSearchMatch && webSearchMatch[1]) query = webSearchMatch[1].trim();
    else if (googleSearchMatch && googleSearchMatch[1]) query = googleSearchMatch[1].trim();
    else if (searchOnWebMatch && searchOnWebMatch[1]) query = searchOnWebMatch[1].trim();
    else if (openAndSearchMatch && openAndSearchMatch[1]) query = openAndSearchMatch[1].trim();
    else if (bareGoogleMatch && bareGoogleMatch[1]) query = bareGoogleMatch[1].trim();
    else if (searchTopicMatch && searchTopicMatch[1]) query = searchTopicMatch[1].trim();
    else if (browseMatch && browseMatch[1]) query = browseMatch[1].trim();

    query = query
      .replace(/^(for|about)\s+/i, "")
      .replace(/\s+(on|in)\s+(the\s+)?(web|google|internet)$/i, "")
      .trim();

    if (query) {
      return {
        isAction: true,
        type: "browser_tab",
        url: `https://www.google.com/search?q=${encodeURIComponent(query)}`,
        topic: query,
        platform: "google",
        description: `Google for "${query}"`,
      };
    }

    if (/^(open\s+)?(google|web|browser|chrome|safari)(\.com)?$/i.test(lower)) {
      return {
        isAction: true,
        type: "browser_tab",
        url: "https://www.google.com",
        platform: "google",
        description: "Google Search",
      };
    }
  }

  // 7. GitHub Patterns
  if (lower.includes("github")) {
    const ghSearchMatch = cleaned.match(/(?:github\s+(?:search\s+)?|search\s+github\s+for\s+)(.+)$/i);
    if (ghSearchMatch && ghSearchMatch[1]) {
      const q = ghSearchMatch[1].replace(/^\.com\s*/i, "").trim();
      if (q && q !== "com") {
        return {
          isAction: true,
          type: "browser_tab",
          url: `https://github.com/search?q=${encodeURIComponent(q)}`,
          topic: q,
          platform: "github",
          description: `GitHub for "${q}"`,
        };
      }
    }
    return {
      isAction: true,
      type: "browser_tab",
      url: "https://github.com",
      platform: "github",
      description: "GitHub",
    };
  }

  // 8. Wikipedia Patterns
  if (lower.includes("wikipedia")) {
    const wikiSearchMatch = cleaned.match(/(?:wikipedia\s+(?:search\s+)?|search\s+wikipedia\s+for\s+)(.+)$/i);
    if (wikiSearchMatch && wikiSearchMatch[1]) {
      const q = wikiSearchMatch[1].replace(/^\.org\s*/i, "").trim();
      if (q && q !== "org") {
        return {
          isAction: true,
          type: "browser_tab",
          url: `https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(q)}`,
          topic: q,
          platform: "wikipedia",
          description: `Wikipedia for "${q}"`,
        };
      }
    }
    return {
      isAction: true,
      type: "browser_tab",
      url: "https://www.wikipedia.org",
      platform: "wikipedia",
      description: "Wikipedia",
    };
  }

  // 9. Popular Websites shortcuts: "open <site>" or bare "<site>"
  const popularSites: Record<string, string> = {
    reddit: "https://www.reddit.com",
    twitter: "https://x.com",
    x: "https://x.com",
    notion: "https://www.notion.so",
    gmail: "https://mail.google.com",
    mail: "https://mail.google.com",
    netflix: "https://www.netflix.com",
    amazon: "https://www.amazon.com",
    chatgpt: "https://chatgpt.com",
  };

  for (const [name, target] of Object.entries(popularSites)) {
    const regex = new RegExp(`^(?:open\\s+)?${name}(?:\\.com)?$`, "i");
    if (regex.test(lower)) {
      return {
        isAction: true,
        type: "browser_tab",
        url: target,
        platform: "generic",
        description: name.toUpperCase(),
      };
    }
  }

  // 10. General Domain format: "open <domain.ext>" or "<domain.ext>"
  const domainMatch = cleaned.match(
    /^(?:open\s+(?:website\s+)?)?([a-zA-Z0-9-]+\.(?:com|org|net|io|in|co|ai|dev|app|edu|gov|so|me|xyz)(?:\/[^\s]*)?)$/i
  );
  if (domainMatch && domainMatch[1]) {
    const domain = domainMatch[1];
    return {
      isAction: true,
      type: "browser_tab",
      url: `https://${domain}`,
      platform: "direct",
      description: domain,
    };
  }

  // 11. "open website <destination>"
  const openWebsiteMatch = cleaned.match(/^open\s+website\s+(.+)$/i);
  if (openWebsiteMatch && openWebsiteMatch[1]) {
    const dest = openWebsiteMatch[1].trim();
    const finalUrl = /^https?:\/\//i.test(dest) ? dest : `https://${dest.replace(/\s+/g, "")}.com`;
    return {
      isAction: true,
      type: "browser_tab",
      url: finalUrl,
      platform: "generic",
      description: finalUrl,
    };
  }

  return { isAction: false, description: "" };
}

/**
 * Builds authentic J.A.R.V.I.S. conversational permission questions.
 */
export function buildJarvisPromptText(intent: ParsedActionIntent, userTitle: string): string {
  const isSir = userTitle === "Sir";
  const isBro = userTitle === "Bro";

  if (intent.type === "mac_app") {
    if (isBro) return `Want me to fire up ${intent.appName} for you, Bro?`;
    if (isSir) return `Shall I open ${intent.appName} for you, Sir?`;
    return `Shall I open ${intent.appName} for you, ${userTitle}?`;
  }

  if (intent.type === "mac_folder") {
    const label = intent.label || "Downloads";
    if (isBro) return `Want me to pull up your ${label} folder, Bro?`;
    if (isSir) return `Would you like me to open your ${label} folder, Sir?`;
    return `Shall I open your ${label} folder for you, ${userTitle}?`;
  }

  // Browser Tab
  if (intent.platform === "youtube" && intent.topic) {
    if (isBro) return `Want me to pull up "${intent.topic}" on YouTube, Bro?`;
    if (isSir) return `Shall I pull up "${intent.topic}" on YouTube for you, Sir?`;
    return `Shall I open that YouTube search for you, ${userTitle}?`;
  }

  if (intent.platform === "google" && intent.topic) {
    if (isBro) return `Want me to search the web for "${intent.topic}", Bro?`;
    if (isSir) return `Shall I search the web for "${intent.topic}" for you, Sir?`;
    return `Shall I search the web for that, ${userTitle}?`;
  }

  if (isBro) return `Want me to open that up in your browser, Bro?`;
  if (isSir) return `Shall I open that in your browser for you, Sir?`;
  return `Shall I open that in your browser for you, ${userTitle}?`;
}

/**
 * Backward compatibility wrapper for existing tests and components
 */
export function parseWebNavigationIntent(input: string): ParsedWebIntent {
  const result = parseActionIntent(input);
  return {
    ...result,
    isNavigation: result.isAction && result.type === "browser_tab",
  };
}
