// src/lib/site-fonts.ts — fonts wedding website templates can use (wedding-site-templates-admin-spec.md).
// Each font only declares @font-face and a CSS variable (--wsf-*); nothing is preloaded, so a
// browser downloads only the fonts the site's template actually uses (FONTS in site-templates.ts
// points at these variables). Adding a font = add it here and in FONTS, then deploy.
// next/font needs every option written out as a literal (no spreads or shared objects).
import {
  Cinzel,
  Cormorant_Garamond,
  DM_Sans,
  Great_Vibes,
  Inter,
  Lora,
  Marcellus,
  Montserrat,
  Playfair_Display,
  Plus_Jakarta_Sans,
  Source_Serif_4,
} from "next/font/google";

const cormorant = Cormorant_Garamond({ subsets: ["latin"], display: "swap", preload: false, weight: ["400", "500", "600", "700"], variable: "--wsf-cormorant" });
const playfair = Playfair_Display({ subsets: ["latin"], display: "swap", preload: false, variable: "--wsf-playfair" });
const marcellus = Marcellus({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--wsf-marcellus" });
const cinzel = Cinzel({ subsets: ["latin"], display: "swap", preload: false, variable: "--wsf-cinzel" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], display: "swap", preload: false, variable: "--wsf-jakarta" });
const montserrat = Montserrat({ subsets: ["latin"], display: "swap", preload: false, variable: "--wsf-montserrat" });
const inter = Inter({ subsets: ["latin"], display: "swap", preload: false, variable: "--wsf-inter" });
const lora = Lora({ subsets: ["latin"], display: "swap", preload: false, variable: "--wsf-lora" });
const sourceSerif = Source_Serif_4({ subsets: ["latin"], display: "swap", preload: false, variable: "--wsf-source-serif" });
const dmSans = DM_Sans({ subsets: ["latin"], display: "swap", preload: false, variable: "--wsf-dm-sans" });
const greatVibes = Great_Vibes({ subsets: ["latin"], display: "swap", preload: false, weight: "400", variable: "--wsf-great-vibes" });

/** Put on an element wrapping a wedding site so the --wsf-* variables resolve. */
export const siteFontVariables = [
  cormorant, playfair, marcellus, cinzel, jakarta, montserrat, inter, lora, sourceSerif, dmSans, greatVibes,
].map((f) => f.variable).join(" ");
