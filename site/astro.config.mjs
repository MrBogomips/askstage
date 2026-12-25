// The AskStage user documentation on the MrBogomips site harness. The URL, base path, languages,
// colour and texts come from the site's entry ("askstage") in the governed-site registry of
// @mrbogomips/seo; the site adds its title, sidebar and edit link.
import { defineSiteConfig } from "@mrbogomips/theme";

const REPO_URL = "https://github.com/MrBogomips/askstage";

export default defineSiteConfig("askstage", {
  valueProposition: {
    en: "better questions, better answers, better work",
    it: "domande migliori, risposte e lavoro migliori",
  },
  zoomImages: true,
  starlight: {
    title: "AskStage",
    social: [{ icon: "github", label: "GitHub", href: REPO_URL }],
    editLink: { baseUrl: `${REPO_URL}/edit/main/site/` },
    sidebar: [
      { label: "Overview", translations: { it: "Panoramica" }, slug: "" },
      {
        label: "Get started",
        translations: { it: "Per iniziare" },
        items: [
          { label: "Install", translations: { it: "Installazione" }, slug: "install" },
          { label: "A first session", translations: { it: "Una prima sessione" }, slug: "first-session" },
          { label: "Prompt gallery", translations: { it: "Galleria di prompt" }, slug: "prompts" },
          { label: "Best use and deep sessions", translations: { it: "Uso migliore e sessioni deep" }, slug: "best-use" },
        ],
      },
      {
        label: "Using the board",
        translations: { it: "Usare la bacheca" },
        items: [
          { label: "Answering", translations: { it: "Rispondere" }, slug: "answering" },
          { label: "Links to documents and pages", translations: { it: "Link a documenti e pagine" }, slug: "links" },
          { label: "Chat and the agent's status", translations: { it: "Chat e stato dell’agente" }, slug: "chat" },
          { label: "Layout, themes and preferences", translations: { it: "Layout, temi e preferenze" }, slug: "look" },
          { label: "Closing and feedback", translations: { it: "Chiusura e feedback" }, slug: "closing-and-feedback" },
          { label: "Access from your network", translations: { it: "Accesso dalla rete" }, slug: "lan" },
        ],
      },
      {
        label: "Reference",
        translations: { it: "Riferimento" },
        items: [
          { label: "Privacy and security", translations: { it: "Privacy e sicurezza" }, slug: "security" },
          { label: "Writing pages", translations: { it: "Scrivere le pagine" }, slug: "page-authors" },
          { label: "Contributing", translations: { it: "Contribuire" }, slug: "contributing" },
        ],
      },
    ],
  },
});
