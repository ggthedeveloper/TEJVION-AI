import { describe, it, expect } from "vitest";
import {
  parseWebNavigationIntent,
  parseActionIntent,
  buildJarvisPromptText,
} from "../../client/src/utils/webIntentParser.js";

describe("Web & YouTube Intent Parser (<webIntentParser />)", () => {
  describe("YouTube Commands & Topic Searches", () => {
    it("parses 'search youtube for lofi hip hop'", () => {
      const res = parseWebNavigationIntent("search youtube for lofi hip hop");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("youtube");
      expect(res.topic).toBe("lofi hip hop");
      expect(res.url).toBe("https://www.youtube.com/results?search_query=lofi%20hip%20hop");
    });

    it("parses 'play arijit singh on youtube'", () => {
      const res = parseWebNavigationIntent("play arijit singh on youtube");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("youtube");
      expect(res.topic).toBe("arijit singh");
      expect(res.url).toBe("https://www.youtube.com/results?search_query=arijit%20singh");
    });

    it("parses user typo 'search youtuvbr for interstellar theme'", () => {
      const res = parseWebNavigationIntent("search youtuvbr for interstellar theme");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("youtube");
      expect(res.topic).toBe("interstellar theme");
      expect(res.url).toBe("https://www.youtube.com/results?search_query=interstellar%20theme");
    });

    it("parses 'youtube lofi beats'", () => {
      const res = parseWebNavigationIntent("youtube lofi beats");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("youtube");
      expect(res.topic).toBe("lofi beats");
      expect(res.url).toBe("https://www.youtube.com/results?search_query=lofi%20beats");
    });

    it("parses 'open youtube and search coding tutorials'", () => {
      const res = parseWebNavigationIntent("open youtube and search coding tutorials");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("youtube");
      expect(res.topic).toBe("coding tutorials");
      expect(res.url).toBe("https://www.youtube.com/results?search_query=coding%20tutorials");
    });

    it("parses bare 'open youtube' and 'youtuvbr'", () => {
      expect(parseWebNavigationIntent("open youtube").url).toBe("https://www.youtube.com");
      expect(parseWebNavigationIntent("youtube").url).toBe("https://www.youtube.com");
      expect(parseWebNavigationIntent("youtuvbr").url).toBe("https://www.youtube.com");
    });
  });

  describe("Web & Google Search Topic Commands", () => {
    it("parses 'search web for latest AI news'", () => {
      const res = parseWebNavigationIntent("search web for latest AI news");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("google");
      expect(res.topic).toBe("latest AI news");
      expect(res.url).toBe("https://www.google.com/search?q=latest%20AI%20news");
    });

    it("parses 'search google for apple stock'", () => {
      const res = parseWebNavigationIntent("search google for apple stock");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("google");
      expect(res.topic).toBe("apple stock");
      expect(res.url).toBe("https://www.google.com/search?q=apple%20stock");
    });

    it("parses 'google quantum computing'", () => {
      const res = parseWebNavigationIntent("google quantum computing");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("google");
      expect(res.topic).toBe("quantum computing");
      expect(res.url).toBe("https://www.google.com/search?q=quantum%20computing");
    });

    it("parses 'search topic for machine learning'", () => {
      const res = parseWebNavigationIntent("search topic for machine learning");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("google");
      expect(res.topic).toBe("machine learning");
      expect(res.url).toBe("https://www.google.com/search?q=machine%20learning");
    });

    it("parses 'find recipe for pasta on the web'", () => {
      const res = parseWebNavigationIntent("find recipe for pasta on the web");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("google");
      expect(res.topic).toBe("recipe for pasta");
      expect(res.url).toBe("https://www.google.com/search?q=recipe%20for%20pasta");
    });

    it("parses bare 'open web' and 'google'", () => {
      expect(parseWebNavigationIntent("open web").url).toBe("https://www.google.com");
      expect(parseWebNavigationIntent("open browser").url).toBe("https://www.google.com");
      expect(parseWebNavigationIntent("google").url).toBe("https://www.google.com");
    });
  });

  describe("Conversational Wake Word & Filler Cleansing", () => {
    it("cleans 'hey tej, search youtube for lofi'", () => {
      const res = parseWebNavigationIntent("hey tej, search youtube for lofi");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("youtube");
      expect(res.topic).toBe("lofi");
      expect(res.url).toBe("https://www.youtube.com/results?search_query=lofi");
    });

    it("cleans 'jarvis please search web for nextjs 15'", () => {
      const res = parseWebNavigationIntent("jarvis please search web for nextjs 15");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("google");
      expect(res.topic).toBe("nextjs 15");
      expect(res.url).toBe("https://www.google.com/search?q=nextjs%2015");
    });

    it("cleans 'can you please open youtube?'", () => {
      const res = parseWebNavigationIntent("can you please open youtube?");
      expect(res.isNavigation).toBe(true);
      expect(res.platform).toBe("youtube");
      expect(res.url).toBe("https://www.youtube.com");
    });
  });

  describe("Direct Domains & Popular Websites", () => {
    it("parses explicit domain 'github.com'", () => {
      const res = parseWebNavigationIntent("github.com");
      expect(res.isNavigation).toBe(true);
      expect(res.url).toBe("https://github.com");
    });

    it("parses 'open reddit'", () => {
      const res = parseWebNavigationIntent("open reddit");
      expect(res.isNavigation).toBe(true);
      expect(res.url).toBe("https://www.reddit.com");
    });

    it("parses explicit full URL 'https://news.ycombinator.com'", () => {
      const res = parseWebNavigationIntent("https://news.ycombinator.com");
      expect(res.isNavigation).toBe(true);
      expect(res.url).toBe("https://news.ycombinator.com");
    });
  });

  describe("Mac Applications & Folders Intent Parsing", () => {
    it("parses Mac app 'open vs code'", () => {
      const res = parseActionIntent("open vs code");
      expect(res.isAction).toBe(true);
      expect(res.type).toBe("mac_app");
      expect(res.appName).toBe("Visual Studio Code");
    });

    it("parses Mac app 'open terminal'", () => {
      const res = parseActionIntent("open terminal");
      expect(res.isAction).toBe(true);
      expect(res.type).toBe("mac_app");
      expect(res.appName).toBe("Terminal");
    });

    it("parses Mac app 'open calculator' and 'notes'", () => {
      expect(parseActionIntent("open calculator").appName).toBe("Calculator");
      expect(parseActionIntent("open notes").appName).toBe("Notes");
    });

    it("parses Mac folder 'open downloads folder'", () => {
      const res = parseActionIntent("open downloads folder");
      expect(res.isAction).toBe(true);
      expect(res.type).toBe("mac_folder");
      expect(res.folderName).toBe("downloads");
      expect(res.label).toBe("Downloads");
    });

    it("parses Mac folder 'open my desktop'", () => {
      const res = parseActionIntent("open my desktop");
      expect(res.isAction).toBe(true);
      expect(res.type).toBe("mac_folder");
      expect(res.folderName).toBe("desktop");
    });
  });

  describe("J.A.R.V.I.S. Conversational Prompt Formatter", () => {
    it("formats authentic J.A.R.V.I.S. voice question for Mac app", () => {
      const intent = parseActionIntent("open vs code");
      expect(buildJarvisPromptText(intent, "Sir")).toBe("Shall I open Visual Studio Code for you, Sir?");
      expect(buildJarvisPromptText(intent, "Gaurav")).toBe("Shall I open Visual Studio Code for you, Gaurav?");
      expect(buildJarvisPromptText(intent, "Bhai")).toBe("Bhai, Visual Studio Code open karoon aapke liye?");
    });

    it("formats authentic J.A.R.V.I.S. voice question for Mac folder", () => {
      const intent = parseActionIntent("open downloads folder");
      expect(buildJarvisPromptText(intent, "Sir")).toBe("Would you like me to open your Downloads folder, Sir?");
      expect(buildJarvisPromptText(intent, "Bhai")).toBe("Bhai, Downloads folder open kar doon?");
    });

    it("formats authentic J.A.R.V.I.S. voice question for YouTube search", () => {
      const intent = parseActionIntent("search youtube for interstellar theme");
      expect(buildJarvisPromptText(intent, "Sir")).toBe("Shall I pull up \"interstellar theme\" on YouTube for you, Sir?");
      expect(buildJarvisPromptText(intent, "Bhai")).toBe("Bhai, YouTube pe \"interstellar theme\" chala doon?");
    });
  });

  describe("Non-Navigation Conversational Prompts", () => {
    it("does not treat general questions as navigation intents", () => {
      expect(parseWebNavigationIntent("what is quantum entanglement?").isNavigation).toBe(false);
      expect(parseWebNavigationIntent("write a python script to parse csv").isNavigation).toBe(false);
      expect(parseWebNavigationIntent("tell me a joke").isNavigation).toBe(false);
      expect(parseWebNavigationIntent("hello how are you today").isNavigation).toBe(false);
    });
  });
});
