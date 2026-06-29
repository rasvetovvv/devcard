import {
  ArrowRight,
  BadgeCheck,
  Ban,
  Bot,
  Briefcase,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Flag,
  Github,
  Globe,
  Heart,
  History,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  Link as LinkIcon,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  MousePointerClick,
  Palette,
  Percent,
  Phone,
  PlayCircle,
  Plus,
  QrCode,
  Rocket,
  Save,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tags,
  Trash2,
  UploadCloud,
  UserRound
} from "lucide-react";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";

import { AdminApi, AuthApi, DevCardApi, getToken, setToken } from "./api";
import type {
  CatalogFilters,
  DevCard,
  DevCardHistory,
  HostedSiteFile,
  LayoutBlock,
  LayoutSectionId,
  PricingItem,
  ProjectItem,
  TestimonialItem,
  TokenResponse,
  User
} from "./types";

const templateOptions = [
  { value: "minimal", label: "Minimal" },
  { value: "creator", label: "Creator" },
  { value: "agency", label: "Agency" },
  { value: "dark", label: "Dark" },
  { value: "resume", label: "Resume" }
];

// Structural card shapes (independent of color).
const cardStyleOptions = [
  { value: "soft", label: "Soft" },
  { value: "sharp", label: "Sharp" },
  { value: "glass", label: "Glass" },
  { value: "outline", label: "Outline" }
];

// Whole-page structure — genuinely different HTML arrangements, not just colors.
const pageTemplateOptions = [
  { value: "stack", label: "Stack", hint: "Hero on top, sections stacked" },
  { value: "sidebar", label: "Sidebar", hint: "Sticky profile left, content right" },
  { value: "centered", label: "Centered", hint: "Narrow, everything centered" },
  { value: "magazine", label: "Magazine", hint: "Wide hero, two-column grid" }
];

function normalizePageTemplate(value: string | null | undefined) {
  return pageTemplateOptions.some((option) => option.value === value) ? (value as string) : "stack";
}

// Fonts available from the loaded Google Fonts (see index.html).
const fontOptions = [
  { value: "inter", label: "Inter", stack: '"Inter", system-ui, sans-serif' },
  { value: "grotesk", label: "Space Grotesk", stack: '"Space Grotesk", system-ui, sans-serif' },
  { value: "manrope", label: "Manrope", stack: '"Manrope", system-ui, sans-serif' },
  { value: "poppins", label: "Poppins", stack: '"Poppins", system-ui, sans-serif' },
  { value: "mono", label: "JetBrains Mono", stack: '"JetBrains Mono", ui-monospace, monospace' },
  { value: "serif", label: "Serif", stack: 'ui-serif, Georgia, "Times New Roman", serif' }
];

// Section ids in default order — declared before presets/templates that reference them.
const layoutSectionIds: LayoutSectionId[] = [
  "about",
  "availability",
  "links",
  "skills",
  "projects",
  "pricing",
  "testimonials",
  "lead",
  "qr"
];

function orderLayout(order: LayoutSectionId[]): LayoutBlock[] {
  const seen = new Set<LayoutSectionId>();
  const blocks: LayoutBlock[] = [];
  for (const id of order) {
    if (layoutSectionIds.includes(id) && !seen.has(id)) {
      seen.add(id);
      blocks.push({ id, visible: true });
    }
  }
  for (const id of layoutSectionIds) {
    if (!seen.has(id)) blocks.push({ id, visible: true });
  }
  return blocks;
}

function defaultLayout(): LayoutBlock[] {
  return layoutSectionIds.map((id) => ({ id, visible: true }));
}

function normalizeLayout(value: unknown): LayoutBlock[] {
  const seen = new Set<LayoutSectionId>();
  const blocks: LayoutBlock[] = [];
  if (Array.isArray(value)) {
    for (const raw of value) {
      const id = (typeof raw === "string" ? raw : (raw as LayoutBlock)?.id) as LayoutSectionId;
      const visible = typeof raw === "object" && raw !== null ? (raw as LayoutBlock).visible !== false : true;
      if (layoutSectionIds.includes(id) && !seen.has(id)) {
        seen.add(id);
        blocks.push({ id, visible });
      }
    }
  }
  for (const id of layoutSectionIds) {
    if (!seen.has(id)) blocks.push({ id, visible: true });
  }
  return blocks;
}

// Color palettes the user can apply with one tap — far from "just white".
const colorPresets: { name: string; primary: string; accent: string; background: string; surface?: string; text?: string }[] = [
  { name: "Cobalt", primary: "#2563eb", accent: "#16a34a", background: "#ffffff" },
  { name: "Midnight", primary: "#6366f1", accent: "#22d3ee", background: "#0b1020", surface: "#161c33", text: "#eef1ff" },
  { name: "Onyx", primary: "#a78bfa", accent: "#f472b6", background: "#0a0a0c", surface: "#16161c", text: "#f4f4f7" },
  { name: "Aurora", primary: "#22d3ee", accent: "#a855f7", background: "#06141b", surface: "#0e2430", text: "#e6fbff" },
  { name: "Sunset", primary: "#fb7185", accent: "#fbbf24", background: "#1a0f1a", surface: "#2a182a", text: "#ffeef5" },
  { name: "Forest", primary: "#34d399", accent: "#a3e635", background: "#07150f", surface: "#0f241a", text: "#e7fff3" },
  { name: "Ocean", primary: "#38bdf8", accent: "#2dd4bf", background: "#04121f", surface: "#0c2235", text: "#e3f4ff" },
  { name: "Plum", primary: "#c084fc", accent: "#f0abfc", background: "#140b1f", surface: "#241335", text: "#f7ecff" },
  { name: "Ember", primary: "#f97316", accent: "#ef4444", background: "#160d08", surface: "#271509", text: "#ffece0" },
  { name: "Mono", primary: "#e5e7eb", accent: "#9ca3af", background: "#0c0c0d", surface: "#18181b", text: "#fafafa" },
  { name: "Sky", primary: "#0ea5e9", accent: "#6366f1", background: "#f0f7ff", surface: "#ffffff", text: "#0b1727" },
  { name: "Sand", primary: "#b45309", accent: "#15803d", background: "#fbf6ee", surface: "#ffffff", text: "#1c1408" }
];

// Full templates set theme + colors + font + layout in one click.
const cardTemplates: {
  name: string;
  description: string;
  theme: string;
  page_template: string;
  card_style: string;
  font: string;
  primary_color: string;
  accent_color: string;
  background_color: string;
  surface_color?: string | null;
  text_color?: string | null;
  layout: LayoutBlock[];
}[] = [
  {
    name: "Neon Dev",
    description: "Dark, glassy, projects-first.",
    theme: "dark",
    page_template: "stack",
    card_style: "glass",
    font: "grotesk",
    primary_color: "#6366f1",
    accent_color: "#22d3ee",
    background_color: "#0b1020",
    surface_color: "#161c33",
    text_color: "#eef1ff",
    layout: orderLayout(["about", "links", "skills", "projects", "pricing", "testimonials", "availability", "lead", "qr"])
  },
  {
    name: "Studio",
    description: "Agency layout, sticky profile sidebar.",
    theme: "agency",
    page_template: "sidebar",
    card_style: "soft",
    font: "manrope",
    primary_color: "#0ea5e9",
    accent_color: "#6366f1",
    background_color: "#f0f7ff",
    surface_color: "#ffffff",
    text_color: "#0b1727",
    layout: orderLayout(["about", "availability", "pricing", "skills", "projects", "links", "testimonials", "lead", "qr"])
  },
  {
    name: "Résumé",
    description: "Clean centered CV, skills first.",
    theme: "resume",
    page_template: "centered",
    card_style: "outline",
    font: "serif",
    primary_color: "#1f2937",
    accent_color: "#b45309",
    background_color: "#ffffff",
    surface_color: "#f8fafc",
    text_color: "#111827",
    layout: orderLayout(["about", "skills", "projects", "pricing", "links", "testimonials", "availability", "lead", "qr"])
  },
  {
    name: "Minimal Mono",
    description: "Monochrome magazine grid.",
    theme: "minimal",
    page_template: "magazine",
    card_style: "sharp",
    font: "mono",
    primary_color: "#e5e7eb",
    accent_color: "#9ca3af",
    background_color: "#0c0c0d",
    surface_color: "#18181b",
    text_color: "#fafafa",
    layout: orderLayout(["about", "links", "skills", "projects", "lead", "pricing", "testimonials", "availability", "qr"])
  },
  {
    name: "Sunset Creator",
    description: "Warm, bold, testimonial-driven.",
    theme: "creator",
    page_template: "stack",
    card_style: "glass",
    font: "poppins",
    primary_color: "#fb7185",
    accent_color: "#fbbf24",
    background_color: "#1a0f1a",
    surface_color: "#2a182a",
    text_color: "#ffeef5",
    layout: orderLayout(["about", "testimonials", "skills", "projects", "pricing", "links", "availability", "lead", "qr"])
  }
];

const layoutSectionMeta: Record<LayoutSectionId, { label: string; hint: string }> = {
  about: { label: "About / Bio", hint: "Headline and short bio" },
  availability: { label: "Availability", hint: "Open-for-work banner" },
  links: { label: "Contact buttons", hint: "Telegram, GitHub, site, email" },
  skills: { label: "Skills", hint: "Tag cloud of your stack" },
  projects: { label: "Projects", hint: "Portfolio gallery" },
  pricing: { label: "Services & prices", hint: "Packages and rates" },
  testimonials: { label: "Testimonials", hint: "Client quotes" },
  lead: { label: "Contact form", hint: "Lead capture form" },
  qr: { label: "QR share", hint: "Scan-to-open QR block" }
};

const projectCategories = ["bot", "frontend", "backend", "AI", "automation"] as const;
const catalogQuickFilters = ["Python", "JS", "Bot Developer", "AI", "Frontend"];

const emptyCard: DevCard = {
  id: 0,
  user_id: 0,
  slug: "creator",
  subdomain: null,
  custom_domain: null,
  display_name: "Alex Maker",
  headline: "Full-stack developer for bots, APIs, and launch-ready products",
  bio: "I help founders and teams turn messy ideas into working web products, Telegram bots, automations, and admin tools.",
  location: "Remote",
  avatar_url: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=300&q=80",
  cover_url: "https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=1400&q=80",
  github_url: "https://github.com/",
  telegram_url: "https://t.me/vexory",
  website_url: "https://vexory.xyz",
  contact_email: "hello@vexory.xyz",
  whatsapp_url: "https://wa.me/10000000000",
  linkedin_url: "https://www.linkedin.com/",
  theme: "creator",
  page_template: "stack",
  font: "inter",
  card_style: "soft",
  primary_color: "#2563eb",
  accent_color: "#16a34a",
  background_color: "#ffffff",
  surface_color: null,
  text_color: null,
  qr_color: "#0f172a",
  qr_logo_url: "",
  available_for_work: true,
  availability_note: "Available for selected projects",
  skills: ["Python", "JavaScript", "FastAPI", "React", "Telegram Bots", "PostgreSQL"],
  projects: [
    {
      title: "Telegram launch kit",
      category: "bot",
      description: "Mini app, bot menu, auth, payments-ready backend, and admin tools.",
      url: "https://vexory.xyz",
      github_url: "https://github.com/",
      demo_url: "https://vexory.xyz",
      video_url: "",
      image_url: "https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=900&q=80",
      tech_tags: ["Python", "FastAPI", "Telegram"],
      changelog: ["Mini App auth", "QR scan tracking", "Admin moderation"],
      featured: true,
      is_private: false
    },
    {
      title: "Automation backend",
      category: "automation",
      description: "APIs, parsers, dashboards, and integrations for internal workflows.",
      url: "https://github.com/",
      github_url: "https://github.com/",
      demo_url: "",
      video_url: "",
      image_url: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=900&q=80",
      tech_tags: ["PostgreSQL", "Docker", "Workers"],
      changelog: ["Queue dashboards", "Webhook retries"],
      featured: false,
      is_private: false
    }
  ],
  pricing: [
    { title: "Profile audit", price: "$49", description: "Positioning, links, copy, and portfolio structure." },
    { title: "MVP build", price: "$499+", description: "Mini app, bot, API, admin, and deployment package." }
  ],
  testimonials: [
    {
      name: "Nikita, SaaS founder",
      role: "Product client",
      quote: "The first working version shipped faster than our internal team expected."
    },
    {
      name: "Anna, agency lead",
      role: "Automation client",
      quote: "Clear scope, clean admin panel, and a bot our operators actually use."
    }
  ],
  layout: defaultLayout(),
  is_public: true,
  hosted_site_enabled: false,
  hosted_site_files: [],
  view_count: 128,
  click_count: 42,
  qr_scan_count: 12,
  completion_percent: 100,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString()
};

type AuthState = {
  user: User | null;
  loading: boolean;
  applyToken: (payload: TokenResponse) => void;
  logout: () => void;
  refresh: () => Promise<void>;
};

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  const refresh = async () => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    try {
      const currentUser = await AuthApi.me();
      setUser(currentUser);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const auth: AuthState = {
    user,
    loading,
    refresh,
    applyToken: (payload) => {
      setToken(payload.access_token);
      setUser(payload.user);
    },
    logout: () => {
      setToken(null);
      setUser(null);
    }
  };

  return (
    <Routes>
      <Route path="/" element={<DomainAwareHome auth={auth} />} />
      <Route path="/login" element={<AuthPage mode="login" auth={auth} />} />
      <Route path="/register" element={<AuthPage mode="register" auth={auth} />} />
      <Route path="/catalog" element={<CatalogPage auth={auth} />} />
      <Route
        path="/app"
        element={
          <RequireAuth auth={auth}>
            <Dashboard auth={auth} />
          </RequireAuth>
        }
      />
      <Route path="/mini" element={<MiniApp auth={auth} />} />
      <Route
        path="/admin"
        element={
          <RequireAuth auth={auth}>
            <AdminPage auth={auth} />
          </RequireAuth>
        }
      />
      <Route path="/u/:slug" element={<PublicCardPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

// Reveals a section once it scrolls into view. Hidden state is gated behind
// `.has-js` in CSS, so content stays visible if this never runs.
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      node.classList.add("is-revealed");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.18, rootMargin: "0px 0px -6% 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return ref;
}

function RequireAuth({ auth, children }: { auth: AuthState; children: JSX.Element }) {
  if (auth.loading) return <LoadingScreen label="Loading profile" />;
  if (!auth.user) return <Navigate to="/login" replace />;
  return children;
}

function DomainAwareHome({ auth }: { auth: AuthState }) {
  const shouldCheckDomain = !isPlatformHost(window.location.hostname);
  const projectKey = new URLSearchParams(window.location.search).get("project_key");
  const [checked, setChecked] = useState(!shouldCheckDomain);
  const [card, setCard] = useState<DevCard | null>(null);

  useEffect(() => {
    if (!shouldCheckDomain) return;
    DevCardApi.publicByDomain(window.location.host, projectKey)
      .then((payload) => setCard(coerceCard(payload)))
      .catch(() => setChecked(true));
  }, [projectKey, shouldCheckDomain]);

  if (card) return card.hosted_site_enabled ? <HostedSiteFrame card={card} mode="domain" /> : <PublicCardView card={card} />;
  if (!checked) return <LoadingScreen label="Loading public card" />;
  return <Landing auth={auth} />;
}

function Shell({ auth, children, compact = false }: { auth: AuthState; children: React.ReactNode; compact?: boolean }) {
  const location = useLocation();
  const user = auth.user;
  const active = (path: string) => (location.pathname === path ? "active" : "");
  return (
    <div className={compact ? "shell shell-compact" : "shell"}>
      <aside className="side-nav" aria-label="Main navigation">
        <div className="side-nav-top">
          <Link className="brand" to="/">
            <span className="brand-mark">D</span>
            <span>DevCard</span>
          </Link>
          <nav>
            <Link className={active("/app")} to="/app">
              <LayoutDashboard size={18} />
              Editor
            </Link>
            <Link className={active("/catalog")} to="/catalog">
              <Search size={18} />
              Catalog
            </Link>
            <Link to="/">
              <Globe size={18} />
              Public site
            </Link>
            {user?.role === "admin" && (
              <Link className={active("/admin")} to="/admin">
                <Shield size={18} />
                Admin
              </Link>
            )}
          </nav>
          <div className="side-promo">
            <span className="side-promo-icon">
              <Sparkles size={16} />
            </span>
            <strong>Make it yours</strong>
            <p>Themes, drag-and-drop layout, custom subdomain & QR sharing.</p>
          </div>
        </div>
        <div className="side-nav-foot">
          <div className="side-user">
            <span className="side-avatar">
              {user?.avatar_url ? <img src={user.avatar_url} alt="" /> : initials(user?.name || "U")}
            </span>
            <div className="side-user-meta">
              <strong>{user?.name || "Creator"}</strong>
              <small>{user?.telegram_username ? `@${user.telegram_username}` : user?.username || user?.email || ""}</small>
            </div>
          </div>
          <button className="ghost-button" type="button" onClick={auth.logout}>
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside>
      <main className="workspace">{children}</main>
    </div>
  );
}

function Landing({ auth }: { auth: AuthState }) {
  const goToBuilder = auth.user ? "/app" : "/register";

  const audiences = [
    { icon: <Layers size={34} />, title: "Developers", text: "Showcase your code, skills and experience." },
    { icon: <Bot size={34} />, title: "Bot Makers", text: "Present your bots and integrations." },
    { icon: <Briefcase size={34} />, title: "Freelancers", text: "Get more clients with a professional profile." },
    { icon: <Sparkles size={34} />, title: "AI Automators", text: "Highlight your AI tools and automations." },
    { icon: <FileText size={34} />, title: "Students", text: "Build your personal brand early." },
    { icon: <UserRound size={34} />, title: "Agencies", text: "Present your team and services." }
  ];

  const pricing = [
    { name: "Free", price: "$0", text: "Perfect to get started.", items: ["Basic profile", "Up to 3 projects", "QR code", "Basic themes", "Community support"] },
    { name: "Pro", price: "$7", text: "Everything you need to grow.", featured: true, items: ["Unlimited projects", "Custom domain", "Advanced analytics", "Custom themes", "Priority support"] },
    { name: "VIP", price: "$19", text: "For professionals and teams.", items: ["All Pro features", "Team members", "White-label options", "API access", "Dedicated support"] }
  ];

  return (
    <div className="landing-v2">
      <header className="landing-v2-nav">
        <Link className="landing-v2-brand" to="/">
          <span className="landing-v2-logo"><span /></span>
          <strong>DevCard</strong>
        </Link>
        <nav>
          <a href="#features">Features</a>
          <Link to="/catalog">Catalog</Link>
          <a href="#templates">Templates</a>
          <a href="#pricing">Pricing</a>
          <Link to="/mini">Mini App</Link>
        </nav>
        <div className="landing-v2-actions">
          {auth.user ? <Link className="nav-login" to="/app">Dashboard</Link> : <Link className="nav-login" to="/login">Log in</Link>}
          <Link className="nav-create" to={goToBuilder}>Create your card</Link>
        </div>
      </header>

      <main>
        <section className="landing-v2-hero">
          <div className="hero-left">
            <span className="hero-mini-pill"><Sparkles size={14} /> Telegram Mini App</span>
            <h1>One link for your developer <span>identity</span></h1>
            <p>
              DevCard helps developers and digital specialists create a beautiful public card with Telegram, GitHub,
              skills, projects, pricing, services and a shareable QR code.
            </p>
            <div className="hero-cta-row">
              <Link className="big-gradient-btn" to={goToBuilder}><Rocket size={18} /> Get started</Link>
              <Link className="big-outline-btn" to="/mini"><Phone size={18} /> Open in Telegram</Link>
            </div>
            <div className="hero-feature-pills">
              <span><Check size={14} />Telegram Mini App</span>
              <span><Check size={14} />Public profile</span>
              <span><QrCode size={14} />QR sharing</span>
              <span><Sparkles size={14} />Fast setup</span>
            </div>
          </div>

          <div className="hero-product-stage" aria-label="DevCard product preview">
            <div className="dashboard-mockup">
              <aside>
                <b><span className="tiny-logo" /> DevCard</b>
                {['Dashboard', 'Profile', 'Skills', 'Projects', 'Services', 'Pricing', 'Links', 'Appearance', 'Analytics', 'Settings'].map((item, index) => (
                  <span className={index === 0 ? 'active' : ''} key={item}>{item}</span>
                ))}
              </aside>
              <section className="mock-form">
                <h4>Profile</h4>
                <label>Basic information</label>
                <div className="mock-input"><span>Name</span><b>Alex Morgan</b></div>
                <div className="mock-input tall"><span>Headline</span><b>Full-Stack Developer & AI Enthusiast</b></div>
                <div className="mock-input"><span>Availability</span><b className="green-dot">Available for work</b></div>
                <label>Skills</label>
                <div className="mock-tags">{['TypeScript', 'React', 'Node.js', 'Python', 'AI Tools', 'Next.js'].map((tag) => <i key={tag}>{tag}</i>)}</div>
                <label>Projects</label>
                <div className="mock-project">DevFlow <small>Web App</small></div>
                <div className="mock-project">TG AI Assistant <small>Bot</small></div>
              </section>
              <section className="mock-live">
                <div className="mock-live-head">
                  <span>Live preview</span>
                  <span className="lv2-live"><span className="lv2-live-dot" />LIVE</span>
                </div>
                <div className="live-card-mini">
                  <img src={emptyCard.avatar_url || ""} alt="Alex Morgan" />
                  <h3>Alex Morgan <BadgeCheck size={15} /></h3>
                  <p>Full-Stack Developer & AI Enthusiast</p>
                  <div className="live-socials"><i>↗</i><i>G</i><i>in</i><i>𝕏</i><i>✉</i></div>
                  <div className="live-skills">{['TypeScript', 'React', 'Node.js', 'Python', 'DevCard'].map((tag) => <b key={tag}>{tag}</b>)}</div>
                  <div className="live-price"><span>Starting from</span><strong>$40 <em>/ project</em></strong></div>
                  <Link to={goToBuilder}>Hire me</Link>
                </div>
              </section>
            </div>
            <div className="phone-mockup">
              <div className="phone-top">9:41 <span>▰</span></div>
              <img src={emptyCard.avatar_url || ""} alt="Alex Morgan" />
              <h3>Alex Morgan</h3>
              <p>Full-Stack Developer<br />AI Enthusiast</p>
              <div className="phone-icons"><span /> <span /> <span /> <span /></div>
              <QRCodeSVG value="https://vexory.xyz/u/alex" size={102} />
              <small>devcard.link</small>
            </div>
          </div>
        </section>

        <section id="features" className="feature-strip">
          {[
            [<Eye size={32} />, 'Live preview', 'See changes in real-time as you build your perfect card.'],
            [<MessageCircle size={32} />, 'Telegram login', 'One-tap login with Telegram. No passwords, no hassle.'],
            [<Globe size={32} />, 'Public profile', 'Your own link and QR code to share anywhere.'],
            [<Percent size={32} />, 'Analytics', 'Track views, clicks and engagement on your card.']
          ].map(([icon, title, text]) => (
            <article className="glass-feature" key={String(title)}>{icon}<div><h3>{title}</h3><p>{text}</p></div></article>
          ))}
        </section>

        <section id="templates" className="audience-section">
          <h2>Built for <span>creators</span> and developers</h2>
          <div className="audience-grid">
            {audiences.map((item) => <article key={item.title}>{item.icon}<h3>{item.title}</h3><p>{item.text}</p></article>)}
          </div>
        </section>

        <section className="steps-section">
          <h2>How it works</h2>
          <div className="steps-row">
            {[
              ['1', 'Create account', 'Log in with Telegram in one tap.'],
              ['2', 'Customize your card', 'Add your info, skills, projects, pricing and links.'],
              ['3', 'Share your link & QR', 'Get your public link and QR code. Share everywhere!']
            ].map(([num, title, text], index) => (
              <div className="step-card" key={num}><b>{num}</b><span><strong>{title}</strong><small>{text}</small></span>{index < 2 && <i>›</i>}</div>
            ))}
          </div>
        </section>

        <section className="everything-section">
          <div className="everything-copy">
            <h2>Everything you need<br />in one place</h2>
            <p>Powerful editor with live preview. Make it yours in minutes.</p>
            {['Editable sections', 'Projects & services', 'Pricing & packages', 'Social & contact links', 'Custom themes', 'QR code & sharing'].map((item) => <span key={item}><Check size={16} /> {item}</span>)}
          </div>
          <div className="editor-showcase">
            <div className="editor-sidebar">{['⌁','♙','☰','◉','⛓','◌'].map((x) => <i key={x}>{x}</i>)}</div>
            <div className="appearance-panel">
              <h4>Appearance</h4>
              <small>Theme</small>
              <div className="color-row">{['#3997ff','#6545ff','#22c7a8','#f0527c','#f97316','#40c878'].map((c) => <i style={{background:c}} key={c} />)}<b>+</b></div>
              <small>Font</small><div className="select-mock">Inter</div>
              <small>Banner</small><div className="banner-gradient" />
              <small>Card style</small><div className="style-row"><i/><i/><i/><i/></div>
            </div>
            <div className="editor-card-preview"><ProfileMini /></div>
            <div className="share-panel"><h4>Share your card</h4><QRCodeSVG value="https://vexory.xyz/u/alex" size={138} /><small>Scan or share your link</small><div>vexory.xyz/alex <Copy size={14}/></div></div>
          </div>
        </section>

        <section id="pricing" className="pricing-section">
          <div className="pricing-title"><h2>Simple pricing. Powerful features.</h2><div><b>Monthly</b><span>Yearly (Save 20%)</span></div></div>
          <div className="pricing-grid">
            {pricing.map((plan) => <article className={plan.featured ? 'price-card featured' : 'price-card'} key={plan.name}>{plan.featured && <em>Most popular</em>}<h3>{plan.name}</h3><p><strong>{plan.price}</strong> / month</p><small>{plan.text}</small>{plan.items.map((it) => <span key={it}><Check size={15}/>{it}</span>)}<Link to={goToBuilder}>{plan.featured ? 'Start Pro trial' : plan.name === 'VIP' ? 'Go VIP' : 'Get started'}</Link></article>)}
          </div>
        </section>

        <section className="reviews-section">
          <h2>Loved by developers worldwide</h2>
          <div className="reviews-grid">
            {[
              ['Artem S.', 'Full-Stack Developer', 'DevCard is the easiest way to share what I do. My clients love the clean look and QR code.'],
              ['Lena K.', 'AI Automator', 'I use DevCard for my AI automation services. It looks professional and helps me get more leads.'],
              ['Ryan M.', 'CS Student', 'As a student, DevCard helped me build my personal brand and land my first freelance gig.'],
              ['Team Nova', 'Digital Agency', 'We created team cards for our agency. Clean, fast and packed with useful features.']
            ].map(([name, role, quote], i) => <article key={name}><img src={`https://i.pravatar.cc/96?img=${12 + i}`} alt={name}/><p>{quote}</p><b>{name}</b><small>{role}</small><span>{[0, 1, 2, 3, 4].map((s) => <Star key={s} size={13} />)}</span></article>)}
          </div>
        </section>

        <section className="final-cta">
          <div><h2>Turn your profile into a<br />shareable client-ready card</h2><p>Join thousands of developers and creators building their brand with DevCard.</p></div>
          <ul><li>Set up in minutes</li><li>No credit card required</li><li>Works everywhere</li></ul>
          <Link to={goToBuilder}><Rocket size={18} /> Create your card now</Link>
        </section>
      </main>

      <footer className="landing-v2-footer">
        <div><Link className="landing-v2-brand" to="/"><span className="landing-v2-logo"><span /></span><strong>DevCard</strong></Link><p>Your developer identity.<br />One link, infinite opportunities.</p></div>
        <div><b>Product</b><a href="#features">Features</a><a href="#templates">Templates</a><a href="#pricing">Pricing</a><Link to="/mini">Mini App</Link></div>
        <div><b>Company</b><a>About us</a><a>Blog</a><a>Roadmap</a><a>Changelog</a></div>
        <div><b>Resources</b><a>FAQ</a><a>Help Center</a><a>Contact</a><a>Terms of Service</a></div>
        <div><b>Legal</b><a>Privacy Policy</a><a>Terms of Service</a><a>Cookies Policy</a></div>
        <p>Made with ❤️ by Vexory<br />© {new Date().getFullYear()} Vexory. All rights reserved.</p>
      </footer>
    </div>
  );
}

function ProfileMini() {
  return (
    <div className="profile-mini-card">
      <img src={emptyCard.avatar_url || ""} alt="Alex Morgan" />
      <h3>Alex Morgan <BadgeCheck size={15}/></h3>
      <p>Full-Stack Developer & AI Enthusiast</p>
      <div className="mini-tag-row">{['TypeScript','React','Node.js','Python','DevCard'].map((tag) => <span key={tag}>{tag}</span>)}</div>
      <div className="mini-services"><b>Web App<br/><small>from $500</small></b><b>Telegram Bot<br/><small>from $250</small></b><b>Consulting<br/><small>$60/hour</small></b></div>
      <div className="mini-card-actions"><a>Hire me</a><a>View projects</a></div>
    </div>
  );
}

function AuthPage({ mode, auth }: { mode: "login" | "register"; auth: AuthState }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (auth.user) return <Navigate to="/app" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response =
        mode === "register"
          ? await AuthApi.register({ name, email, password })
          : await AuthApi.login({ login: email.trim(), password });
      auth.applyToken(response);
      navigate("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auth failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <Link className="brand" to="/">
        <span className="brand-mark">D</span>
        <span>DevCard</span>
      </Link>
      <form className="auth-card" onSubmit={submit}>
        <h1>{mode === "register" ? "Create your DevCard" : "Log in to DevCard"}</h1>
        {mode === "register" && (
          <label>
            Name
            <input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} />
          </label>
        )}
        <label>
          {mode === "register" ? "Email" : "Email or username"}
          <input
            type={mode === "register" ? "email" : "text"}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder={mode === "register" ? "" : "email or Telegram-issued username"}
            autoCapitalize="none"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={mode === "register" ? 8 : 1}
          />
        </label>
        {error && <p className="error-text">{error}</p>}
        <button className="primary-button full-width" disabled={busy} type="submit">
          {busy ? <Loader2 className="spin" size={18} /> : <Check size={18} />}
          {mode === "register" ? "Create account" : "Log in"}
        </button>
        {mode === "login" && (
          <p className="auth-hint">No password yet? Open the bot in Telegram and send /login — it sends your username and password.</p>
        )}
        <Link className="text-link" to={mode === "register" ? "/login" : "/register"}>
          {mode === "register" ? "Already have an account?" : "Create an account"}
        </Link>
      </form>
    </main>
  );
}

function Dashboard({ auth, mini = false }: { auth: AuthState; mini?: boolean }) {
  const [cards, setCards] = useState<DevCard[]>([]);
  const [card, setCard] = useState<DevCard | null>(null);
  const [history, setHistory] = useState<DevCardHistory[]>([]);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [githubUsername, setGithubUsername] = useState("");
  const [importingGithub, setImportingGithub] = useState(false);
  const cardExportRef = useRef<HTMLElement>(null);

  useEffect(() => {
    DevCardApi.mineList()
      .then((payload) => {
        const normalized = payload.map(coerceCard);
        setCards(normalized);
        setCard(normalized[0] || null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Cannot load card"));
  }, []);

  useEffect(() => {
    if (!card?.id) return;
    DevCardApi.history(card.id).then(setHistory).catch(() => setHistory([]));
  }, [card?.id]);

  const publicUrl = useMemo(() => {
    if (!card) return "";
    if (card.public_url) return card.public_url;
    if (card.custom_domain) return `https://${card.custom_domain}`;
    if (card.subdomain) return `https://${card.subdomain}.vexory.xyz`;
    return `${window.location.origin}/u/${card.slug}`;
  }, [card]);

  const qrUrl = useMemo(() => (card ? card.qr_url || `${window.location.origin}/api/devcards/public/${card.slug}/qr` : ""), [card]);

  const completion = useMemo(() => (card ? calculateCompletion(card) : 0), [card]);
  const shareText = useMemo(() => (card ? shareTextForCard(card, publicUrl) : ""), [card, publicUrl]);

  const patchCard = (patch: Partial<DevCard>) => {
    if (!card) return;
    setCard({ ...card, ...patch });
  };

  const saveSubdomain = async (subdomain: string | null) => {
    if (!card) return;
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const saved = coerceCard(await DevCardApi.setSubdomain(card.id, subdomain));
      setCard(saved);
      setCards((items) => items.map((item) => (item.id === saved.id ? saved : item)));
      setStatus(saved.subdomain ? `Subdomain connected: ${saved.subdomain}.vexory.xyz` : "Subdomain removed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Subdomain update failed");
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const save = async () => {
    if (!card) return;
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const payload = sanitizeCard(card);
      const saved = coerceCard(await DevCardApi.save(payload, card.id));
      setCard(saved);
      setCards((items) => items.map((item) => (item.id === saved.id ? saved : item)));
      DevCardApi.history(saved.id).then(setHistory).catch(() => setHistory([]));
      setStatus("Saved and ready to share");
      if (mini) {
        telegramFeedback("success", "DevCard saved");
      }
      await auth.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const createCard = async () => {
    setSaving(true);
    setError("");
    try {
      const created = coerceCard(await DevCardApi.create({ display_name: `${auth.user?.name || "Creator"} card`, theme: "creator" }));
      setCards((items) => [...items, created]);
      setCard(created);
      setStatus("New card created");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot create card");
    } finally {
      setSaving(false);
    }
  };

  const importGithubProjects = async () => {
    if (!card || !githubUsername.trim()) return;
    setImportingGithub(true);
    setError("");
    setStatus("");
    try {
      const imported = (await DevCardApi.importGithubProjects(githubUsername.trim())).map(normalizeProject);
      if (!imported.length) {
        setStatus("No public owner repositories found");
        return;
      }
      patchCard({ projects: [...card.projects, ...imported].slice(0, 12) });
      setStatus(`Imported ${imported.length} GitHub projects`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "GitHub import failed");
    } finally {
      setImportingGithub(false);
    }
  };

  const downloadCard = async (format: "png" | "pdf") => {
    if (!cardExportRef.current || !card) return;
    setStatus("");
    setError("");
    try {
      await exportCard(cardExportRef.current, `${card.slug}-devcard`, format);
      setStatus(`Downloaded ${format.toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed");
    }
  };

  const copyPublicLink = async () => {
    await copy(publicUrl);
    setStatus("Public link copied");
    telegramFeedback("success", "Link copied");
  };

  const openPublicCard = () => {
    const webApp = window.Telegram?.WebApp;
    if (webApp?.openLink) {
      webApp.openLink(publicUrl);
    } else {
      window.open(publicUrl, "_blank", "noreferrer");
    }
  };

  const shareCard = async () => {
    try {
      await sharePublicCard(card, publicUrl, shareText);
      setStatus("Share action ready");
      telegramFeedback("success", "Share ready");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Share failed");
      telegramFeedback("error", "Share failed");
    }
  };

  useEffect(() => {
    if (!mini || !card) return;
    const mainButton = window.Telegram?.WebApp?.MainButton;
    if (!mainButton) return;
    const handler = () => {
      void save();
    };
    if (mainButton.setText) {
      mainButton.setText(saving ? "Saving..." : "Save DevCard");
    } else {
      mainButton.text = saving ? "Saving..." : "Save DevCard";
    }
    mainButton.onClick?.(handler);
    mainButton.show();
    return () => {
      mainButton.offClick?.(handler);
      mainButton.hide();
    };
  }, [mini, card, saving]);

  if (error && !card) {
    return (
      <Shell auth={auth} compact={mini}>
        <StatePanel title="Could not load your card" detail={error} />
      </Shell>
    );
  }

  if (!card) {
    return (
      <Shell auth={auth} compact={mini}>
        <LoadingScreen label="Loading editor" inline />
      </Shell>
    );
  }

  return (
    <Shell auth={auth} compact={mini}>
      <EditorWorkspace
        auth={auth}
        card={card}
        cards={cards}
        history={history}
        completion={completion}
        publicUrl={publicUrl}
        qrUrl={qrUrl}
        status={status}
        error={error}
        saving={saving}
        mini={mini}
        githubUsername={githubUsername}
        importingGithub={importingGithub}
        cardExportRef={cardExportRef}
        onPatch={patchCard}
        onSave={save}
        onSubdomainSave={saveSubdomain}
        onSelectCard={setCard}
        onCreateCard={createCard}
        onGithubUsername={setGithubUsername}
        onImportGithub={importGithubProjects}
        onShare={shareCard}
        onCopy={copyPublicLink}
        onOpenPublic={openPublicCard}
        onDownload={downloadCard}
      />
    </Shell>
  );
}

type EditorProps = {
  auth: AuthState;
  card: DevCard;
  cards: DevCard[];
  history: DevCardHistory[];
  completion: number;
  publicUrl: string;
  qrUrl: string;
  status: string;
  error: string;
  saving: boolean;
  mini: boolean;
  githubUsername: string;
  importingGithub: boolean;
  cardExportRef: React.RefObject<HTMLElement>;
  onPatch: (patch: Partial<DevCard>) => void;
  onSave: () => Promise<void>;
  onSubdomainSave: (subdomain: string | null) => Promise<void>;
  onSelectCard: (card: DevCard) => void;
  onCreateCard: () => Promise<void>;
  onGithubUsername: (value: string) => void;
  onImportGithub: () => Promise<void>;
  onShare: () => Promise<void>;
  onCopy: () => Promise<void>;
  onOpenPublic: () => void;
  onDownload: (format: "png" | "pdf") => Promise<void>;
};

const editorTabs = [
  { id: "content", label: "Content", icon: <FileText size={17} /> },
  { id: "appearance", label: "Appearance", icon: <Palette size={17} /> },
  { id: "layout", label: "Layout", icon: <Layers size={17} /> },
  { id: "links", label: "Links", icon: <LinkIcon size={17} /> },
  { id: "domain", label: "Domain", icon: <Globe size={17} /> },
  { id: "site", label: "Self-hosted", icon: <Code2 size={17} /> },
  { id: "analytics", label: "Analytics", icon: <Eye size={17} /> },
  { id: "settings", label: "Settings", icon: <SlidersHorizontal size={17} /> }
] as const;

type EditorTabId = (typeof editorTabs)[number]["id"];

function EditorWorkspace(props: EditorProps) {
  const { auth, card, cards, completion, publicUrl, qrUrl, status, error, saving, mini } = props;
  const [tab, setTab] = useState<EditorTabId>("content");
  const [previewOpen, setPreviewOpen] = useState(false);

  return (
    <div className={mini ? "editor-shell is-mini" : "editor-shell"}>
      <header className="editor-top">
        <div className="editor-top-id">
          <p className="muted">
            {auth.user?.telegram_username ? `@${auth.user.telegram_username}` : auth.user?.username || auth.user?.email || "Creator"}
          </p>
          <div className="editor-title-row">
            <h1>{mini ? "Mini editor" : "Card studio"}</h1>
            <StatusLight live={card.is_public} />
            <span className="completion-pill">{completion}% filled</span>
          </div>
        </div>
        <div className="editor-actions">
          <button className="ghost-chip" type="button" onClick={props.onCopy} aria-label="Copy link">
            <Copy size={16} />
          </button>
          <button className="ghost-chip" type="button" onClick={props.onShare} aria-label="Share">
            <Send size={16} />
          </button>
          {!mini && (
            <>
              <button className="ghost-chip" type="button" onClick={() => props.onDownload("png")}>
                <Download size={16} />
                PNG
              </button>
              <button className="ghost-chip" type="button" onClick={() => props.onDownload("pdf")}>
                <FileText size={16} />
                PDF
              </button>
            </>
          )}
          <button className="primary-button" type="button" onClick={props.onSave} disabled={saving}>
            {saving ? <Loader2 className="spin" size={17} /> : <Save size={17} />}
            Save
          </button>
        </div>
      </header>

      <CardSwitcher cards={cards} activeId={card.id} onSelect={props.onSelectCard} onCreate={props.onCreateCard} />

      <nav className="editor-tabbar" aria-label="Editor sections">
        {editorTabs.map((item) => (
          <button
            className={tab === item.id ? "editor-tab active" : "editor-tab"}
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="editor-body">
        <section className="editor-main">
          {tab === "content" && <ContentTab {...props} />}
          {tab === "appearance" && <AppearanceTab card={card} onPatch={props.onPatch} />}
          {tab === "layout" && <LayoutTab card={card} onPatch={props.onPatch} />}
          {tab === "links" && <LinksTab card={card} onPatch={props.onPatch} />}
          {tab === "domain" && <DomainTab card={card} publicUrl={publicUrl} onPatch={props.onPatch} onSubdomainSave={props.onSubdomainSave} />}
          {tab === "site" && <HostedSiteTab card={card} publicUrl={publicUrl} onPatch={props.onPatch} />}
          {tab === "analytics" && <AnalyticsTab {...props} />}
          {tab === "settings" && <SettingsTab {...props} />}
          {(status || error) && <p className={error ? "error-text" : "success-text"}>{error || status}</p>}
        </section>

        <aside className={previewOpen ? "editor-preview open" : "editor-preview"}>
          <div className="preview-sticky">
            <div className="preview-head">
              <span>Live preview</span>
              <StatusLight live={card.is_public} />
            </div>
            <ProfilePreview card={card} publicUrl={publicUrl} exportRef={props.cardExportRef} />
            <div className="qr-panel">
              <QRCodeSVG value={qrUrl} size={108} fgColor={safeColor(card.qr_color, "#0f172a")} imageSettings={qrLogo(card)} />
              <div>
                <h3>QR share</h3>
                <a className="text-link" href={publicUrl} target="_blank" rel="noreferrer">
                  Open public page
                  <ExternalLink size={15} />
                </a>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <button className="preview-fab" type="button" onClick={() => setPreviewOpen((value) => !value)}>
        <Eye size={18} />
        {previewOpen ? "Hide preview" : "Preview"}
      </button>
    </div>
  );
}

function ContentTab(props: EditorProps) {
  const { card, onPatch, publicUrl } = props;
  return (
    <div className="tab-stack">
      <div className="panel-card">
        <div className="section-mini-title">
          <ImageIcon size={18} />
          <h2>Branding — avatar & cover</h2>
        </div>
        <p className="panel-hint">Paste an image URL. The cover is the banner behind your name; the avatar is your round photo.</p>
        <div className="branding-editor">
          <div className="branding-cover">
            {card.cover_url ? <img src={card.cover_url} alt="Cover preview" /> : <span className="branding-empty">No cover</span>}
            <div className="branding-avatar">
              {card.avatar_url ? <img src={card.avatar_url} alt="Avatar preview" /> : initials(card.display_name)}
            </div>
          </div>
          <div className="form-grid">
            <ImageField label="Avatar image" value={card.avatar_url || ""} onChange={(value) => onPatch({ avatar_url: value })} />
            <ImageField label="Cover image" value={card.cover_url || ""} onChange={(value) => onPatch({ cover_url: value })} />
          </div>
        </div>
      </div>

      <div className="panel-card">
        <div className="section-mini-title">
          <UserRound size={18} />
          <h2>Profile</h2>
        </div>
        <div className="form-grid">
          <TextField label="Display name" value={card.display_name} onChange={(value) => onPatch({ display_name: value })} />
          <TextField label="Location" value={card.location || ""} onChange={(value) => onPatch({ location: value })} />
          <TextField label="Headline" value={card.headline} onChange={(value) => onPatch({ headline: value })} wide />
          <label className="field wide">
            Bio
            <textarea value={card.bio} onChange={(event) => onPatch({ bio: event.target.value })} rows={5} />
          </label>
        </div>
        <section className="availability-editor">
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={card.available_for_work}
              onChange={(event) => onPatch({ available_for_work: event.target.checked })}
            />
            Currently available for work
          </label>
          <TextField label="Availability note" value={card.availability_note} onChange={(value) => onPatch({ availability_note: value })} />
        </section>
      </div>

      <div className="panel-card">
        <ArrayEditor
          title="Skills"
          items={card.skills}
          onChange={(skills) => onPatch({ skills })}
          render={(skill, index, update, remove) => (
            <div className="inline-item">
              <input value={skill} onChange={(event) => update(index, event.target.value)} />
              <button className="icon-button" type="button" onClick={() => remove(index)} aria-label="Remove skill">
                <Trash2 size={16} />
              </button>
            </div>
          )}
          create={() => "New skill"}
        />
      </div>

      <div className="panel-card">
        <ProjectPortfolioEditor
          projects={card.projects}
          publicUrl={publicUrl}
          githubUsername={props.githubUsername}
          importing={props.importingGithub}
          onGithubUsername={props.onGithubUsername}
          onImportGithub={props.onImportGithub}
          onChange={(projects) => onPatch({ projects })}
        />
      </div>

      <div className="panel-card">
        <ArrayEditor
          title="Pricing"
          items={card.pricing}
          onChange={(pricing) => onPatch({ pricing })}
          render={(item, index, update, remove) => <PricingFields item={item} index={index} update={update} remove={remove} />}
          create={() => ({ title: "New service", price: "$99+", description: "Short scope and outcome." })}
        />
      </div>

      <div className="panel-card">
        <ArrayEditor
          title="Testimonials"
          items={card.testimonials}
          onChange={(testimonials) => onPatch({ testimonials })}
          render={(item, index, update, remove) => <TestimonialFields item={item} index={index} update={update} remove={remove} />}
          create={() => ({ name: "Client name", role: "Role or company", quote: "Short result-focused review." })}
        />
      </div>
    </div>
  );
}

function AppearanceTab({ card, onPatch }: { card: DevCard; onPatch: (patch: Partial<DevCard>) => void }) {
  const applyTemplate = (template: (typeof cardTemplates)[number]) =>
    onPatch({
      theme: template.theme,
      page_template: template.page_template,
      card_style: template.card_style,
      font: template.font,
      primary_color: template.primary_color,
      accent_color: template.accent_color,
      background_color: template.background_color,
      surface_color: template.surface_color ?? null,
      text_color: template.text_color ?? null,
      layout: template.layout.map((block) => ({ ...block }))
    });

  return (
    <div className="tab-stack">
      <div className="panel-card">
        <div className="section-mini-title">
          <Sparkles size={18} />
          <h2>Templates</h2>
        </div>
        <p className="panel-hint">One tap sets colors, theme, font and section order. Tweak anything afterwards.</p>
        <div className="template-gallery">
          {cardTemplates.map((template) => (
            <button className="template-tile" key={template.name} type="button" onClick={() => applyTemplate(template)}>
              <span
                className="template-swatch"
                style={{
                  background: `linear-gradient(135deg, ${template.primary_color}, ${template.accent_color})`,
                  outline: `3px solid ${template.background_color}`
                }}
              />
              <strong>{template.name}</strong>
              <small>{template.description}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="panel-card">
        <div className="section-mini-title">
          <Palette size={18} />
          <h2>Color palette</h2>
        </div>
        <div className="preset-gallery">
          {colorPresets.map((preset) => {
            const active = card.primary_color === preset.primary && card.background_color === preset.background;
            return (
              <button
                className={active ? "preset-tile active" : "preset-tile"}
                key={preset.name}
                type="button"
                onClick={() =>
                  onPatch({
                    primary_color: preset.primary,
                    accent_color: preset.accent,
                    background_color: preset.background,
                    surface_color: preset.surface ?? null,
                    text_color: preset.text ?? null
                  })
                }
              >
                <span className="preset-bg" style={{ background: preset.background }}>
                  <i style={{ background: preset.primary }} />
                  <i style={{ background: preset.accent }} />
                </span>
                <small>{preset.name}</small>
              </button>
            );
          })}
        </div>
        <div className="form-grid">
          <ColorField label="Primary" value={card.primary_color} onChange={(value) => onPatch({ primary_color: value })} />
          <ColorField label="Accent" value={card.accent_color} onChange={(value) => onPatch({ accent_color: value })} />
          <ColorField label="Background" value={card.background_color} onChange={(value) => onPatch({ background_color: value })} />
          <ColorField
            label="Surface (cards)"
            value={card.surface_color || ""}
            onChange={(value) => onPatch({ surface_color: value })}
            allowEmpty
            onClear={() => onPatch({ surface_color: null })}
          />
          <ColorField
            label="Text"
            value={card.text_color || ""}
            onChange={(value) => onPatch({ text_color: value })}
            allowEmpty
            onClear={() => onPatch({ text_color: null })}
          />
          <ColorField label="QR color" value={card.qr_color} onChange={(value) => onPatch({ qr_color: value })} />
        </div>
        <p className="panel-hint">
          Leave Surface and Text empty for automatic contrast — text stays readable on any background you pick.
        </p>
      </div>

      <div className="panel-card">
        <div className="section-mini-title">
          <Layers size={18} />
          <h2>Page template</h2>
        </div>
        <p className="panel-hint">Changes the whole page structure, not just colors — pick how blocks are arranged.</p>
        <div className="template-structure-grid">
          {pageTemplateOptions.map((option) => (
            <button
              className={normalizePageTemplate(card.page_template) === option.value ? "structure-tile active" : "structure-tile"}
              key={option.value}
              type="button"
              onClick={() => onPatch({ page_template: option.value })}
            >
              <span className={`structure-preview structure-${option.value}`} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <strong>{option.label}</strong>
              <small>{option.hint}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="panel-card">
        <div className="section-mini-title">
          <SlidersHorizontal size={18} />
          <h2>Theme, shape & font</h2>
        </div>
        <label className="field-label">Theme</label>
        <div className="chip-picker">
          {templateOptions.map((option) => (
            <button
              className={card.theme === option.value ? "pick-chip active" : "pick-chip"}
              key={option.value}
              type="button"
              onClick={() => onPatch({ theme: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        <label className="field-label">Card style</label>
        <div className="chip-picker">
          {cardStyleOptions.map((option) => (
            <button
              className={normalizeCardStyle(card.card_style) === option.value ? "pick-chip active" : "pick-chip"}
              key={option.value}
              type="button"
              onClick={() => onPatch({ card_style: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        <label className="field-label">Font</label>
        <div className="chip-picker">
          {fontOptions.map((option) => (
            <button
              className={normalizeFont(card.font) === option.value ? "pick-chip active" : "pick-chip"}
              key={option.value}
              type="button"
              style={{ fontFamily: option.stack }}
              onClick={() => onPatch({ font: option.value })}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="form-grid">
          <TextField label="QR logo URL" value={card.qr_logo_url || ""} onChange={(value) => onPatch({ qr_logo_url: value })} wide />
        </div>
      </div>
    </div>
  );
}

function LayoutTab({ card, onPatch }: { card: DevCard; onPatch: (patch: Partial<DevCard>) => void }) {
  const layout = normalizeLayout(card.layout);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const commit = (next: LayoutBlock[]) => onPatch({ layout: next });

  const move = (from: number, to: number) => {
    if (to < 0 || to >= layout.length) return;
    const next = [...layout];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    commit(next);
  };

  const toggle = (index: number) => {
    const next = layout.map((block, idx) => (idx === index ? { ...block, visible: !block.visible } : block));
    commit(next);
  };

  return (
    <div className="tab-stack">
      <div className="panel-card">
        <div className="section-mini-title">
          <Layers size={18} />
          <h2>Page layout</h2>
        </div>
        <p className="panel-hint">Drag to reorder, or use the arrows. Toggle a block off to hide it — every card looks different.</p>
        <div className="layout-list">
          {layout.map((block, index) => {
            const meta = layoutSectionMeta[block.id];
            return (
              <div
                className={`layout-row${block.visible ? "" : " is-hidden"}${dragIndex === index ? " dragging" : ""}`}
                key={block.id}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (dragIndex === null || dragIndex === index) return;
                  move(dragIndex, index);
                  setDragIndex(index);
                }}
                onDragEnd={() => setDragIndex(null)}
              >
                <span className="layout-grip" aria-hidden="true">
                  ⠿
                </span>
                <div className="layout-meta">
                  <strong>{meta.label}</strong>
                  <small>{meta.hint}</small>
                </div>
                <div className="layout-controls">
                  <button className="icon-button" type="button" onClick={() => move(index, index - 1)} aria-label="Move up" disabled={index === 0}>
                    ↑
                  </button>
                  <button
                    className="icon-button"
                    type="button"
                    onClick={() => move(index, index + 1)}
                    aria-label="Move down"
                    disabled={index === layout.length - 1}
                  >
                    ↓
                  </button>
                  <button
                    className={block.visible ? "toggle-eye on" : "toggle-eye"}
                    type="button"
                    onClick={() => toggle(index)}
                    aria-label={block.visible ? "Hide block" : "Show block"}
                  >
                    <Eye size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <button className="secondary-button" type="button" onClick={() => commit(defaultLayout())}>
          Reset to default order
        </button>
      </div>
    </div>
  );
}

function LinksTab({ card, onPatch }: { card: DevCard; onPatch: (patch: Partial<DevCard>) => void }) {
  return (
    <div className="tab-stack">
      <div className="panel-card">
        <div className="section-mini-title">
          <LinkIcon size={18} />
          <h2>Contact & social links</h2>
        </div>
        <div className="form-grid">
          <TextField label="Telegram URL" value={card.telegram_url || ""} onChange={(value) => onPatch({ telegram_url: value })} />
          <TextField label="GitHub URL" value={card.github_url || ""} onChange={(value) => onPatch({ github_url: value })} />
          <TextField label="Website URL" value={card.website_url || ""} onChange={(value) => onPatch({ website_url: value })} />
          <TextField label="Email" value={card.contact_email || ""} onChange={(value) => onPatch({ contact_email: value })} />
          <TextField label="WhatsApp URL" value={card.whatsapp_url || ""} onChange={(value) => onPatch({ whatsapp_url: value })} />
          <TextField label="LinkedIn URL" value={card.linkedin_url || ""} onChange={(value) => onPatch({ linkedin_url: value })} />
        </div>
      </div>
    </div>
  );
}

function DomainTab({
  card,
  publicUrl,
  onPatch,
  onSubdomainSave
}: {
  card: DevCard;
  publicUrl: string;
  onPatch: (patch: Partial<DevCard>) => void;
  onSubdomainSave: (subdomain: string | null) => Promise<void>;
}) {
  return (
    <div className="tab-stack">
      <div className="panel-card">
        <div className="section-mini-title">
          <LinkIcon size={18} />
          <h2>Public address</h2>
        </div>
        <div className="form-grid">
          <TextField label="Public slug (vexory.xyz/u/…)" value={card.slug} onChange={(value) => onPatch({ slug: slugInput(value) })} wide />
        </div>
        <SubdomainField card={card} onPatch={onPatch} onSubdomainSave={onSubdomainSave} />
      </div>
      <div className="panel-card">
        <div className="section-mini-title">
          <Globe size={18} />
          <h2>Custom domain</h2>
        </div>
        <p className="panel-hint">Bring your own domain (dev.yourname.com). Point its DNS to vexory.xyz, then save it here.</p>
        <div className="form-grid">
          <TextField label="Custom domain" value={card.custom_domain || ""} onChange={(value) => onPatch({ custom_domain: domainInput(value) })} wide />
        </div>
        <a className="text-link" href={publicUrl} target="_blank" rel="noreferrer">
          Open current public URL
          <ExternalLink size={15} />
        </a>
      </div>
    </div>
  );
}

function SubdomainField({
  card,
  onPatch,
  onSubdomainSave
}: {
  card: DevCard;
  onPatch: (patch: Partial<DevCard>) => void;
  onSubdomainSave: (subdomain: string | null) => Promise<void>;
}) {
  const [state, setState] = useState<"idle" | "checking" | "ok" | "taken" | "invalid" | "saving" | "saved" | "error">("idle");
  const [host, setHost] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const value = card.subdomain || "";
  const lastSavedSubdomain = useRef<string | null>(card.subdomain || null);

  useEffect(() => {
    lastSavedSubdomain.current = card.subdomain || null;
  }, [card.id]);

  useEffect(() => {
    setMessage("");
    if (!value) {
      setState("idle");
      setHost("");
      if (!lastSavedSubdomain.current) return;
      const timer = window.setTimeout(() => {
        onSubdomainSave(null)
          .then(() => {
            lastSavedSubdomain.current = null;
          })
          .catch(() => {
            setState("error");
            setMessage("Could not remove subdomain. Try again.");
          });
      }, 650);
      return () => window.clearTimeout(timer);
    }

    setState("checking");
    const timer = window.setTimeout(() => {
      DevCardApi.checkSubdomain(value, card.id)
        .then(async (result) => {
          setHost(result.host || "");
          if (result.reason === "invalid" || !result.value) {
            setState("invalid");
            return;
          }
          if (!result.available) {
            setState("taken");
            return;
          }
          setState("saving");
          await onSubdomainSave(result.value);
          lastSavedSubdomain.current = result.value;
          setState("saved");
          setMessage(`HTTPS is ready: https://${result.host || `${result.value}.vexory.xyz`}`);
        })
        .catch((err) => {
          setState("error");
          setMessage(err instanceof Error ? err.message : "Could not connect subdomain");
        });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [value, card.id]);

  return (
    <div className="subdomain-field">
      <label className="field-label">Subdomain</label>
      <div className="subdomain-row">
        <input
          value={value}
          placeholder="ras"
          onChange={(event) => onPatch({ subdomain: subdomainInput(event.target.value) })}
        />
        <span className="subdomain-suffix">.vexory.xyz</span>
      </div>
      {state === "checking" && <p className="field-note"><Loader2 className="spin" size={13} /> Checking availability…</p>}
      {state === "saving" && <p className="field-note"><Loader2 className="spin" size={13} /> Connecting subdomain and HTTPS…</p>}
      {state === "ok" && <p className="field-note ok"><Check size={13} /> {host || `${value}.vexory.xyz`} is free</p>}
      {state === "saved" && <p className="field-note ok"><Check size={13} /> {message || `${host || `${value}.vexory.xyz`} is connected`}</p>}
      {state === "taken" && <p className="field-note bad"><Ban size={13} /> Taken — try another</p>}
      {state === "invalid" && <p className="field-note bad"><Ban size={13} /> Min 3 chars, a–z, 0–9, hyphen; some names are reserved</p>}
      {state === "error" && <p className="field-note bad"><Ban size={13} /> {message || "Could not connect subdomain"}</p>}
      {!value && <p className="panel-hint">Clear the field to release the subdomain. Another user can claim it after it is removed.</p>}
    </div>
  );
}


function HostedSiteTab({
  card,
  publicUrl,
  onPatch
}: {
  card: DevCard;
  publicUrl: string;
  onPatch: (patch: Partial<DevCard>) => void;
}) {
  const defaultHtml = "<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\" />\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n  <title>My Vexory Site</title>\n  <link rel=\"stylesheet\" href=\"style.css\" />\n</head>\n<body>\n  <main>\n    <h1>Hello from Vexory</h1>\n    <p>Edit index.html and style.css from the dashboard.</p>\n  </main>\n</body>\n</html>";
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<HostedSiteFile[]>(card.hosted_site_files || []);
  const [activePath, setActivePath] = useState("index.html");
  const [pathValue, setPathValue] = useState("index.html");
  const [content, setContent] = useState(defaultHtml);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const currentFile = files.find((item) => item.path === activePath);
  const hostedUrl = card.subdomain ? `https://${card.subdomain}.vexory.xyz` : publicUrl;
  const allowedExtensions = [".html", ".htm", ".css", ".js", ".txt", ".json", ".svg"];

  useEffect(() => {
    DevCardApi.siteFiles(card.id)
      .then((items) => {
        const next = items.length ? items : card.hosted_site_files || [];
        setFiles(next);
        const first = next.find((item) => item.path === "index.html") || next[0];
        if (first) {
          setActivePath(first.path);
          setPathValue(first.path);
          setContent(first.content);
        } else {
          setActivePath("index.html");
          setPathValue("index.html");
          setContent(defaultHtml);
        }
      })
      .catch(() => undefined);
  }, [card.id]);

  const normalizeUploadPath = (file: File) => {
    const raw = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name).replace(/\\/g, "/");
    const clean = raw
      .split("/")
      .filter((part) => part && part !== "." && part !== "..")
      .join("/")
      .slice(0, 160);
    return clean || file.name;
  };

  const isAllowedFile = (path: string) => allowedExtensions.some((extension) => path.toLowerCase().endsWith(extension));

  const readUploadFile = (file: File) =>
    new Promise<HostedSiteFile>((resolve, reject) => {
      const path = normalizeUploadPath(file);
      if (!isAllowedFile(path)) {
        reject(new Error(`${path}: only HTML, CSS, JS, TXT, JSON and SVG are allowed`));
        return;
      }
      if (file.size > 200_000) {
        reject(new Error(`${path}: max file size is 200 KB`));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve({ path, content: String(reader.result || "") });
      reader.onerror = () => reject(new Error(`${path}: could not read file`));
      reader.readAsText(file);
    });

  const applySavedCard = (saved: DevCard) => {
    const normalized = coerceCard(saved);
    onPatch({ hosted_site_files: normalized.hosted_site_files, hosted_site_enabled: normalized.hosted_site_enabled });
    setFiles(normalized.hosted_site_files);
    return normalized;
  };

  const selectFile = (file: HostedSiteFile) => {
    setActivePath(file.path);
    setPathValue(file.path);
    setContent(file.content);
    setMessage("");
    setError("");
  };

  const saveFile = async (override?: HostedSiteFile) => {
    const target = override || { path: pathValue, content };
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const saved = applySavedCard(await DevCardApi.saveSiteFile(card.id, target));
      setActivePath(target.path);
      setPathValue(target.path);
      setContent(target.content);
      setMessage(`Saved ${target.path}`);
      return saved;
    } catch (err) {
      setError(err instanceof Error ? err.message : "File save failed");
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const uploadFiles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files || []);
    if (!selected.length) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const parsed = await Promise.all(selected.map(readUploadFile));
      let saved: DevCard | null = null;
      for (const file of parsed) {
        saved = applySavedCard(await DevCardApi.saveSiteFile(card.id, file));
      }
      const last = parsed[parsed.length - 1];
      setActivePath(last.path);
      setPathValue(last.path);
      setContent(last.content);
      setMessage(`Uploaded ${parsed.length} file${parsed.length === 1 ? "" : "s"}`);
      if (saved) applySavedCard(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
      if (uploadInputRef.current) uploadInputRef.current.value = "";
    }
  };

  const addNewFile = () => {
    const path = window.prompt("File path, e.g. index.html, style.css, pages/about.html", "index.html")?.trim();
    if (!path) return;
    const initial = path.endsWith(".css")
      ? "body {\n  margin: 0;\n  font-family: system-ui, sans-serif;\n  background: #0f172a;\n  color: white;\n}\n"
      : path.endsWith(".js")
        ? "console.log('Hello from Vexory');\n"
        : defaultHtml;
    setActivePath(path);
    setPathValue(path);
    setContent(initial);
    setMessage("New file opened in editor. Click Save file to add it.");
    setError("");
  };

  const deleteFile = async (path: string) => {
    if (!window.confirm(`Delete ${path}?`)) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const saved = applySavedCard(await DevCardApi.deleteSiteFile(card.id, path));
      const first = saved.hosted_site_files[0];
      setActivePath(first?.path || "index.html");
      setPathValue(first?.path || "index.html");
      setContent(first?.content || defaultHtml);
      setMessage(`Deleted ${path}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  };

  const setEnabled = async (enabled: boolean) => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const saved = applySavedCard(await DevCardApi.setHostedSite(card.id, enabled));
      setMessage(enabled ? "Self-hosted site is published" : "Self-hosted site is disabled; DevCard profile is shown again");
      return saved;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish setting failed");
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const sortedFiles = [...files].sort((a, b) => a.path.localeCompare(b.path));
  const totalSize = files.reduce((sum, file) => sum + file.content.length, 0);

  return (
    <div className="tab-stack">
      <div className="panel-card hosted-panel">
        <div className="section-mini-title">
          <Code2 size={18} />
          <h2>Self-hosted HTML/CSS project</h2>
        </div>
        <p className="panel-hint hosted-hint">
          Full static file manager: upload files, add paths, edit code, delete files and publish your site on{" "}
          <span className="hosted-address">/u/{card.slug}</span>
          {card.subdomain ? <> and <span className="hosted-address">{card.subdomain}.vexory.xyz</span></> : null}.
        </p>
        <div className="hosted-mode-switch" aria-label="Project publishing mode">
          <button
            className={!card.hosted_site_enabled ? "hosted-mode-card active" : "hosted-mode-card"}
            type="button"
            disabled={busy}
            onClick={() => setEnabled(false)}
          >
            <Globe size={18} />
            <strong>Vexory Card</strong>
            <span>Visitors see the normal Vexory/DevCard profile builder page.</span>
          </button>
          <button
            className={card.hosted_site_enabled ? "hosted-mode-card active" : "hosted-mode-card"}
            type="button"
            disabled={busy || !files.some((item) => item.path === "index.html")}
            onClick={() => setEnabled(true)}
          >
            <Code2 size={18} />
            <strong>Self-hosted Site</strong>
            <span>Visitors see only your uploaded HTML/CSS/JS project.</span>
          </button>
        </div>
        <div className="hosted-actions hosted-toolbar">
          <input
            ref={uploadInputRef}
            type="file"
            multiple
            accept=".html,.htm,.css,.js,.txt,.json,.svg,text/html,text/css,text/javascript,application/javascript,application/json,image/svg+xml,text/plain"
            hidden
            onChange={uploadFiles}
          />
          <button className="primary-button" type="button" disabled={busy} onClick={() => uploadInputRef.current?.click()}>
            {busy ? <Loader2 className="spin" size={16} /> : <UploadCloud size={16} />}
            Upload files
          </button>
          <button className="secondary-button" type="button" disabled={busy} onClick={addNewFile}>
            <Plus size={16} /> Add file
          </button>
          <button className="secondary-button" type="button" disabled={busy || !files.some((item) => item.path === "index.html")} onClick={() => setEnabled(true)}>
            <Rocket size={16} /> Publish
          </button>
          <button className="ghost-button" type="button" disabled={busy} onClick={() => setEnabled(false)}>
            Show DevCard
          </button>
          <a className="text-link" href={hostedUrl} target="_blank" rel="noreferrer">
            Open public URL <ExternalLink size={14} />
          </a>
        </div>
        <div className="hosted-stats">
          <span>{files.length}/24 files</span>
          <span>{Math.round(totalSize / 1024)} KB total</span>
          <span className={card.hosted_site_enabled ? "ok" : ""}>{card.hosted_site_enabled ? "Self-hosted live" : "DevCard profile live"}</span>
        </div>
      </div>

      <div className="panel-card hosted-editor-grid">
        <aside className="hosted-file-list">
          <div className="hosted-file-list-head">
            <h2>File manager</h2>
            <button className="icon-button" type="button" onClick={addNewFile} aria-label="Add file" disabled={busy}>
              <Plus size={16} />
            </button>
          </div>
          {sortedFiles.map((file) => (
            <div className={file.path === activePath ? "hosted-file-row active" : "hosted-file-row"} key={file.path}>
              <button className="hosted-file" type="button" onClick={() => selectFile(file)}>
                <FileText size={15} />
                <span>{file.path}</span>
                <i>{Math.max(1, Math.round(file.content.length / 1024))} KB</i>
              </button>
              <button className="hosted-file-delete" type="button" onClick={() => deleteFile(file.path)} disabled={busy} aria-label={`Delete ${file.path}`}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          {!files.length && <p className="panel-hint">Upload an HTML project or add index.html manually.</p>}
        </aside>
        <section className="hosted-code-editor">
          <div className="hosted-editor-head">
            <TextField label="File path" value={pathValue} onChange={setPathValue} wide />
            <button className="primary-button" type="button" onClick={() => saveFile()} disabled={busy}>
              {busy ? <Loader2 className="spin" size={16} /> : <Save size={16} />}
              Save file
            </button>
          </div>
          <label className="field wide">
            File content
            <textarea value={content} onChange={(event) => setContent(event.target.value)} rows={18} spellCheck={false} />
          </label>
          <div className="hosted-actions">
            <button className="secondary-button" type="button" onClick={() => saveFile()} disabled={busy}>
              <Save size={16} /> Save current file
            </button>
            {currentFile && (
              <button className="ghost-button" type="button" onClick={() => deleteFile(currentFile.path)} disabled={busy}>
                <Trash2 size={16} /> Delete current file
              </button>
            )}
          </div>
          {message && <p className="success-text">{message}</p>}
          {error && <p className="error-text">{error}</p>}
        </section>
      </div>
    </div>
  );
}

function AnalyticsTab(props: EditorProps) {
  const { card, completion, history } = props;
  return (
    <div className="tab-stack">
      <div className="panel-card">
        <div className="section-mini-title">
          <Eye size={18} />
          <h2>Performance</h2>
        </div>
        <StatStrip card={card} completion={completion} />
      </div>
      <div className="panel-card">
        <OnboardingPanel card={card} completion={completion} />
      </div>
      <div className="panel-card">
        <HistoryPanel history={history} />
      </div>
    </div>
  );
}

function SettingsTab(props: EditorProps) {
  const { auth, card, onPatch } = props;
  return (
    <div className="tab-stack">
      <div className="panel-card">
        <div className="section-mini-title">
          <Eye size={18} />
          <h2>Visibility</h2>
        </div>
        <label className="toggle-row">
          <input type="checkbox" checked={card.is_public} onChange={(event) => onPatch({ is_public: event.target.checked })} />
          {card.is_public ? "Published — visible to everyone" : "Draft — hidden from public pages"}
        </label>
      </div>
      <WebCredentialsPanel auth={auth} />
      <div className="panel-card">
        <div className="section-mini-title">
          <UserRound size={18} />
          <h2>Account</h2>
        </div>
        <div className="account-rows">
          <div><span>Name</span><strong>{auth.user?.name}</strong></div>
          {auth.user?.username && <div><span>Login</span><strong>{auth.user.username}</strong></div>}
          {auth.user?.email && <div><span>Email</span><strong>{auth.user.email}</strong></div>}
          {auth.user?.telegram_username && <div><span>Telegram</span><strong>@{auth.user.telegram_username}</strong></div>}
        </div>
        <button className="ghost-button" type="button" onClick={auth.logout}>
          <LogOut size={16} />
          Log out
        </button>
      </div>
    </div>
  );
}

function WebCredentialsPanel({ auth }: { auth: AuthState }) {
  const [creds, setCreds] = useState<{ username: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const doGenerate = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await AuthApi.webCredentials();
      setCreds({ username: result.username, password: result.password });
      await auth.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create credentials");
    } finally {
      setBusy(false);
    }
  };

  // Always confirm — generating replaces any existing password.
  const generate = () => {
    const message = auth.user?.username
      ? "Generate a NEW password? Your current one will stop working immediately."
      : "Create a website login and password for this account?";
    const tg = window.Telegram?.WebApp;
    if (tg?.showConfirm) {
      tg.showConfirm(message, (confirmed) => {
        if (confirmed) void doGenerate();
      });
    } else if (window.confirm(message)) {
      void doGenerate();
    }
  };

  return (
    <div className="panel-card">
      <div className="section-mini-title">
        <Lock size={18} />
        <h2>Website login & password</h2>
      </div>
      <p className="panel-hint">
        Sign in to the website without Telegram. Generate a username and password — the password is shown once, so copy it now.
      </p>
      {creds ? (
        <div className="creds-box">
          <div className="creds-row">
            <span>Login</span>
            <code>{creds.username}</code>
            <button className="icon-button" type="button" onClick={() => copy(creds.username)} aria-label="Copy login">
              <Copy size={15} />
            </button>
          </div>
          <div className="creds-row">
            <span>Password</span>
            <code>{creds.password}</code>
            <button className="icon-button" type="button" onClick={() => copy(creds.password)} aria-label="Copy password">
              <Copy size={15} />
            </button>
          </div>
          <p className="field-note ok"><Check size={13} /> Saved to your account. Store the password somewhere safe.</p>
        </div>
      ) : (
        <button className="primary-button" type="button" onClick={generate} disabled={busy}>
          {busy ? <Loader2 className="spin" size={16} /> : <Lock size={16} />}
          Generate login & password
        </button>
      )}
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}


function MiniApp({ auth }: { auth: AuthState }) {
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);
  const webApp = window.Telegram?.WebApp;
  const inTelegram = Boolean(webApp && webApp.initData && webApp.initData.length > 0);

  useEffect(() => {
    webApp?.ready();
    webApp?.expand();
    if (!inTelegram) {
      setChecking(false);
      return;
    }
    AuthApi.telegram(webApp!.initData as string)
      .then(auth.applyToken)
      .catch((err) => setError(err instanceof Error ? err.message : "Telegram auth failed"))
      .finally(() => setChecking(false));
  }, []);

  // Hard gate: /mini is a Telegram Mini App surface and must not open as a plain website.
  if (!inTelegram) {
    return (
      <main className="mini-gate">
        <div className="mini-gate-card">
          <span className="mini-gate-logo">
            <Bot size={30} />
          </span>
          <h1>Open inside Telegram</h1>
          <p>This page is the DevCard Mini App. It only works when launched from the Telegram bot.</p>
          <ol className="mini-gate-steps">
            <li>Open the DevCard bot in Telegram</li>
            <li>Tap <b>Open Mini App</b> / <b>/profile</b></li>
            <li>Edit your card right here on mobile</li>
          </ol>
          <div className="mini-gate-actions">
            <Link className="primary-button" to="/app">
              Edit on the web instead
              <ArrowRight size={18} />
            </Link>
            <Link className="secondary-button" to="/">
              Back to site
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (checking || auth.loading) {
    return <LoadingScreen label="Connecting Telegram" />;
  }

  if (!auth.user) {
    return (
      <main className="mini-gate">
        <div className="mini-gate-card">
          <span className="mini-gate-logo">
            <Bot size={30} />
          </span>
          <h1>Telegram login failed</h1>
          <p>{error || "Could not verify your Telegram session. Reopen the Mini App from the bot button."}</p>
          <button className="primary-button" type="button" onClick={() => webApp?.close?.()}>
            Close
          </button>
        </div>
      </main>
    );
  }

  return <Dashboard auth={auth} mini />;
}

function CatalogPage({ auth }: { auth: AuthState }) {
  const [cards, setCards] = useState<DevCard[]>([]);
  const [filters, setFilters] = useState<CatalogFilters>({ sort: "top_week", filter: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async (nextFilters = filters) => {
    setLoading(true);
    setError("");
    try {
      const payload = await DevCardApi.publicCatalog(nextFilters);
      setCards(payload.map(coerceCard));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Catalog failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const updateFilters = (patch: CatalogFilters) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    void load(next);
  };

  const toggleQuickFilter = (value: string) => {
    const current = filters.filter || [];
    const nextFilters = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
    updateFilters({ filter: nextFilters });
  };

  const toggleFavorite = async (card: DevCard) => {
    if (!auth.user) {
      setError("Log in to save favorites.");
      return;
    }
    const nextFavorite = !card.is_favorited;
    setCards((items) =>
      items.map((item) =>
        item.id === card.id
          ? {
              ...item,
              is_favorited: nextFavorite,
              favorite_count: Math.max(0, (item.favorite_count || 0) + (nextFavorite ? 1 : -1))
            }
          : item
      )
    );
    try {
      if (nextFavorite) {
        await DevCardApi.favorite(card.slug);
      } else {
        await DevCardApi.unfavorite(card.slug);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Favorite action failed");
      await load();
    }
  };

  return (
    <main className="catalog-page">
      <header className="catalog-header">
        <Link className="brand" to="/">
          <span className="brand-mark">D</span>
          <span>DevCard</span>
        </Link>
        <div>
          {auth.user ? <Link className="secondary-button" to="/app">Dashboard</Link> : <Link className="secondary-button" to="/login">Log in</Link>}
          <Link className="primary-button" to={auth.user ? "/app" : "/register"}>Create card</Link>
        </div>
      </header>

      <section className="catalog-hero">
        <div>
          <span className="mini-kicker"><Search size={15} /> Public developer catalog</span>
          <h1>Find developers, bot builders, AI makers, and frontend specialists</h1>
          <p>Search by skills, price, language, Telegram username, verified status, and weekly popularity.</p>
        </div>
        <div className="catalog-hero-stats">
          <div><strong>{cards.length}</strong><span>profiles</span></div>
          <div><strong>{cards.filter((card) => card.verified_profile).length}</strong><span>verified</span></div>
          <div><strong>{cards.reduce((sum, card) => sum + (card.weekly_score || 0), 0)}</strong><span>week score</span></div>
        </div>
      </section>

      <section className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={18} />
          <input
            value={filters.q || ""}
            placeholder="Search skills, services, projects"
            onChange={(event) => updateFilters({ q: event.target.value })}
          />
        </label>
        <input value={filters.telegram || ""} placeholder="@telegram username" onChange={(event) => updateFilters({ telegram: event.target.value })} />
        <input value={filters.price || ""} placeholder="Price: $500, audit, MVP" onChange={(event) => updateFilters({ price: event.target.value })} />
        <input value={filters.language || ""} placeholder="Language: RU, EN, Python" onChange={(event) => updateFilters({ language: event.target.value })} />
        <select value={filters.sort || "top_week"} onChange={(event) => updateFilters({ sort: event.target.value as CatalogFilters["sort"] })}>
          <option value="top_week">Top this week</option>
          <option value="favorites">Most favorited</option>
          <option value="updated">Recently updated</option>
        </select>
      </section>

      <section className="catalog-filter-row">
        <span><SlidersHorizontal size={16} /> Filters</span>
        {catalogQuickFilters.map((filter) => (
          <button
            className={filters.filter?.includes(filter) ? "filter-chip active" : "filter-chip"}
            key={filter}
            type="button"
            onClick={() => toggleQuickFilter(filter)}
          >
            {filter}
          </button>
        ))}
        <button className={filters.verified ? "filter-chip active" : "filter-chip"} type="button" onClick={() => updateFilters({ verified: !filters.verified })}>
          <BadgeCheck size={15} />
          Verified
        </button>
        <button className={filters.favorites ? "filter-chip active" : "filter-chip"} type="button" onClick={() => updateFilters({ favorites: !filters.favorites })}>
          <Heart size={15} />
          Favorites
        </button>
      </section>

      {error && <p className="error-text catalog-message">{error}</p>}
      {loading ? (
        <LoadingScreen label="Loading catalog" inline />
      ) : cards.length === 0 ? (
        <StatePanel title="No profiles found" detail="Try fewer filters or search for another skill." />
      ) : (
        <section className="catalog-grid">
          {cards.map((card) => (
            <CatalogCard key={card.id} card={card} onFavorite={() => toggleFavorite(card)} />
          ))}
        </section>
      )}
    </main>
  );
}

function CatalogCard({ card, onFavorite }: { card: DevCard; onFavorite: () => void }) {
  const [reportOpen, setReportOpen] = useState(false);
  return (
    <article className="catalog-card">
      <div className="catalog-card-top">
        <div className="avatar small-avatar">
          {card.avatar_url ? <img src={card.avatar_url} alt="" /> : initials(card.display_name)}
        </div>
        <div>
          <h2>
            {card.display_name}
            {card.verified_profile && <BadgeCheck size={17} />}
          </h2>
          <p>{card.headline}</p>
        </div>
      </div>
      <p className="catalog-card-bio">{card.bio}</p>
      <div className="catalog-card-meta">
        <span><Eye size={14} /> {card.weekly_score || 0} week</span>
        <span><Heart size={14} /> {card.favorite_count || 0}</span>
        {card.telegram_url && <span><MessageCircle size={14} /> Telegram</span>}
      </div>
      <div className="skill-list catalog-skills">
        {card.skills.slice(0, 6).map((skill) => <span key={skill}>{skill}</span>)}
      </div>
      {card.pricing[0] && (
        <div className="catalog-price">
          <strong>{card.pricing[0].title}</strong>
          <span>{card.pricing[0].price}</span>
        </div>
      )}
      <div className="catalog-card-actions">
        <Link className="primary-button" to={`/u/${card.slug}`}>
          Open profile
          <ExternalLink size={16} />
        </Link>
        <button className={card.is_favorited ? "secondary-button is-favorite" : "secondary-button"} type="button" onClick={onFavorite}>
          <Heart size={16} />
          {card.is_favorited ? "Saved" : "Save"}
        </button>
        <button className="icon-button" type="button" onClick={() => setReportOpen((value) => !value)} aria-label="Report profile">
          <Flag size={16} />
        </button>
      </div>
      {reportOpen && <ReportProfileForm slug={card.slug} onDone={() => setReportOpen(false)} />}
    </article>
  );
}

function ReportProfileForm({ slug, onDone }: { slug: string; onDone: () => void }) {
  const [reason, setReason] = useState("spam");
  const [details, setDetails] = useState("");
  const [contact, setContact] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    setError("");
    setStatus("");
    try {
      await DevCardApi.report(slug, { reason, details, contact: contact || null });
      setStatus("Report sent to moderation.");
      setDetails("");
      setContact("");
      window.setTimeout(onDone, 700);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Report failed");
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="report-form" onSubmit={submit}>
      <select value={reason} onChange={(event) => setReason(event.target.value)}>
        <option value="spam">Spam or scam</option>
        <option value="fake">Fake profile</option>
        <option value="abuse">Abusive content</option>
        <option value="other">Other</option>
      </select>
      <textarea value={details} onChange={(event) => setDetails(event.target.value)} placeholder="What should moderators check?" rows={3} />
      <input value={contact} onChange={(event) => setContact(event.target.value)} placeholder="Optional contact" />
      <button className="danger-button" type="submit" disabled={sending}>
        {sending ? <Loader2 className="spin" size={16} /> : <Flag size={16} />}
        Send report
      </button>
      {(status || error) && <p className={error ? "error-text" : "success-text"}>{error || status}</p>}
    </form>
  );
}

function AdminPage({ auth }: { auth: AuthState }) {
  const [overview, setOverview] = useState<Record<string, number>>({});
  const [users, setUsers] = useState<User[]>([]);
  const [cards, setCards] = useState<DevCard[]>([]);
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const [stats, userRows, cardRows] = await Promise.all([AdminApi.overview(), AdminApi.users(), AdminApi.cards()]);
      setOverview(stats);
      setUsers(userRows);
      setCards(cardRows.map(coerceCard));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Admin data failed");
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (auth.user?.role !== "admin") {
    return (
      <Shell auth={auth}>
        <StatePanel title="Admin access required" detail="Your account is not marked as admin." />
      </Shell>
    );
  }

  return (
    <Shell auth={auth}>
      <div className="workspace-header">
        <div>
          <p className="muted">Moderation, visibility, and account control</p>
          <h1>Admin</h1>
        </div>
      </div>
      {error && <p className="error-text">{error}</p>}
      <div className="metric-grid">
        <Metric icon={<UserRound size={20} />} label="Users" value={overview.users || 0} />
        <Metric icon={<BadgeCheck size={20} />} label="Public cards" value={overview.public_cards || 0} />
        <Metric icon={<QrCode size={20} />} label="Drafts" value={overview.draft_cards || 0} />
        <Metric icon={<Eye size={20} />} label="Views" value={overview.views || 0} />
        <Metric icon={<MousePointerClick size={20} />} label="Clicks" value={overview.clicks || 0} />
        <Metric icon={<QrCode size={20} />} label="QR scans" value={overview.qr_scans || 0} />
      </div>

      <section className="admin-table">
        <div className="table-header">
          <h2>Users</h2>
          <span>{users.length} loaded</span>
        </div>
        {users.map((row) => (
          <div className="table-row" key={row.id}>
            <div>
              <strong>{row.name}</strong>
              <p>{row.email || (row.telegram_username ? `@${row.telegram_username}` : `Telegram ${row.telegram_id || ""}`)}</p>
            </div>
            <span className={row.role === "admin" ? "status-pill status-admin" : "status-pill"}>{row.role}</span>
            <button
              className={row.is_verified ? "secondary-button is-favorite" : "secondary-button"}
              type="button"
              onClick={async () => {
                await AdminApi.patchUser(row.id, { is_verified: !row.is_verified });
                await load();
              }}
            >
              <BadgeCheck size={16} />
              {row.is_verified ? "Verified" : "Verify"}
            </button>
            <button
              className={row.is_banned ? "secondary-button" : "danger-button"}
              type="button"
              onClick={async () => {
                await AdminApi.patchUser(row.id, { is_banned: !row.is_banned });
                await load();
              }}
            >
              {row.is_banned ? <Check size={16} /> : <Ban size={16} />}
              {row.is_banned ? "Unban" : "Ban"}
            </button>
          </div>
        ))}
      </section>

      <section className="admin-table">
        <div className="table-header">
          <h2>Cards</h2>
          <span>{cards.length} loaded</span>
        </div>
        {cards.map((row) => (
          <div className="table-row" key={row.id}>
            <div>
              <strong>{row.display_name}</strong>
              <p>/{row.slug} · {row.view_count} views</p>
            </div>
            <StatusLight live={row.is_public} label={row.is_public ? "Public" : "Draft"} />
            <button
              className="secondary-button"
              type="button"
              onClick={async () => {
                await AdminApi.patchCard(row.id, { is_public: !row.is_public });
                await load();
              }}
            >
              {row.is_public ? "Hide" : "Publish"}
            </button>
          </div>
        ))}
      </section>
    </Shell>
  );
}

function PublicCardPage() {
  const { slug = "" } = useParams();
  const projectKey = new URLSearchParams(window.location.search).get("project_key");
  const [card, setCard] = useState<DevCard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    DevCardApi.publicBySlug(slug, projectKey)
      .then((payload) => setCard(coerceCard(payload)))
      .catch((err) => setError(err instanceof Error ? err.message : "Card not found"));
  }, [projectKey, slug]);

  useEffect(() => {
    if (card) {
      updateSeo(card, card.public_url || window.location.href);
    }
  }, [card]);

  if (error) {
    return (
      <StatePanel
        title="Card not found"
        detail="This link may be outdated or the owner hid the card. Check the address or build your own card."
      />
    );
  }

  if (!card) return <LoadingScreen label="Loading public card" />;

  return card.hosted_site_enabled ? <HostedSiteFrame card={card} mode="slug" /> : <PublicCardView card={card} />;
}

function HostedSiteFrame({ card, mode }: { card: DevCard; mode: "slug" | "domain" }) {
  const src =
    mode === "domain"
      ? "/api/devcards/public-domain-site/index.html"
      : `/api/devcards/public/${encodeURIComponent(card.slug)}/site/index.html`;
  return (
    <main className="hosted-public-frame">
      <iframe title={card.display_name || "Hosted site"} src={src} sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox" />
    </main>
  );
}

function PublicCardView({ card }: { card: DevCard }) {
  const publicUrl = card.public_url || window.location.href;
  const qrValue = card.qr_url || publicUrl;
  const layout = normalizeLayout(card.layout);

  useEffect(() => {
    updateSeo(card, publicUrl);
  }, [card, publicUrl]);

  return (
    <main
      className={`public-page theme-${normalizeTheme(card.theme)} card-style-${normalizeCardStyle(
        card.card_style
      )} tpl-${normalizePageTemplate(card.page_template)} ${
        isDarkColor(safeColor(card.background_color, "#ffffff")) ? "is-dark" : "is-light"
      }`}
      style={cardStyle(card)}
    >
      <div className="public-shell">
        <Link className="brand public-brand" to="/">
          <span className="brand-mark">D</span>
          <span>DevCard</span>
        </Link>

        <header className="public-hero">
          {card.cover_url && <img className="public-hero-cover" src={card.cover_url} alt="" />}
          <div className="public-hero-body">
            <div className="public-hero-avatar">
              {card.avatar_url ? <img src={card.avatar_url} alt="" /> : initials(card.display_name)}
            </div>
            <div className="public-hero-text">
              <p className="public-eyebrow">
                <StatusLight live={card.is_public} />
                {card.location || "Available remotely"}
              </p>
              <h1>
                {card.display_name}
                {card.verified_profile && <BadgeCheck size={22} />}
              </h1>
              <p className="public-headline">{card.headline}</p>
            </div>
          </div>
        </header>

        <div className="public-sections">
          {layout
            .filter((block) => block.visible)
            .map((block) => (
              <PublicSection key={block.id} id={block.id} card={card} publicUrl={publicUrl} qrValue={qrValue} />
            ))}
        </div>

        <footer className="public-foot">
          <Link to="/">DevCard by Vexory</Link>
          <span>{card.public_url ? card.public_url.replace(/^https?:\/\//, "") : `vexory.xyz/u/${card.slug}`}</span>
        </footer>
      </div>
    </main>
  );
}

function PublicSection({
  id,
  card,
  publicUrl,
  qrValue
}: {
  id: LayoutSectionId;
  card: DevCard;
  publicUrl: string;
  qrValue: string;
}) {
  if (id === "about") {
    if (!card.bio) return null;
    return (
      <section className="card-block about-block">
        <p className="lead">{card.bio}</p>
      </section>
    );
  }

  if (id === "availability") {
    if (!card.available_for_work) return null;
    return (
      <section className="card-block availability-block">
        <div className="availability-card">
          <Briefcase size={18} />
          <span>{card.availability_note}</span>
        </div>
        <StatStrip card={card} completion={card.completion_percent} publicMode />
      </section>
    );
  }

  if (id === "links") {
    const links = [
      card.telegram_url && { href: card.telegram_url, icon: <MessageCircle size={18} />, label: "Telegram", primary: true },
      card.github_url && { href: card.github_url, icon: <Github size={18} />, label: "GitHub" },
      card.website_url && { href: card.website_url, icon: <LinkIcon size={18} />, label: "Website" },
      card.contact_email && { href: `mailto:${card.contact_email}`, icon: <Mail size={18} />, label: "Email" },
      card.whatsapp_url && { href: card.whatsapp_url, icon: <Phone size={18} />, label: "WhatsApp" },
      card.linkedin_url && { href: card.linkedin_url, icon: <LinkIcon size={18} />, label: "LinkedIn" }
    ].filter(Boolean) as { href: string; icon: JSX.Element; label: string; primary?: boolean }[];
    if (!links.length) return null;
    return (
      <section className="card-block links-block">
        <div className="public-actions">
          {links.map((link) => (
            <a
              className={link.primary ? "primary-button" : "secondary-button"}
              key={link.label}
              href={link.href}
              target={link.href.startsWith("mailto:") ? undefined : "_blank"}
              rel="noreferrer"
              onClick={() => trackCardClick(card)}
            >
              {link.icon}
              {link.label}
            </a>
          ))}
        </div>
      </section>
    );
  }

  if (id === "skills") {
    if (!card.skills.length) return null;
    return (
      <section className="card-block">
        <h2 className="block-title">Skills</h2>
        <div className="skill-list">
          {card.skills.map((skill) => (
            <span key={skill}>{skill}</span>
          ))}
        </div>
      </section>
    );
  }

  if (id === "projects") {
    if (!card.projects.length) return null;
    return (
      <section className="card-block">
        <h2 className="block-title">Projects</h2>
        <div className="project-gallery">
          {card.projects.map((project, index) => (
            <article className={project.featured ? "project-line featured" : "project-line"} key={`${project.title}-${index}`}>
              {project.image_url && <img src={project.image_url} alt="" loading="lazy" />}
              <div className="project-meta-row">
                <span className="project-category">{project.category || "frontend"}</span>
                {project.featured && (
                  <span className="featured-badge">
                    <Star size={12} /> Featured
                  </span>
                )}
                {project.private_unlocked && (
                  <span className="private-badge">
                    <Lock size={12} /> Unlocked
                  </span>
                )}
              </div>
              <strong>{project.title}</strong>
              <span>{project.description}</span>
              {Boolean(project.tech_tags?.length) && (
                <div className="project-tech-tags">
                  {project.tech_tags?.slice(0, 8).map((tag) => (
                    <b key={tag}>{tag}</b>
                  ))}
                </div>
              )}
              {Boolean(project.changelog?.length) && (
                <div className="project-changelog">
                  <small>Changelog</small>
                  {project.changelog?.slice(0, 3).map((entry) => (
                    <p key={entry}>{entry}</p>
                  ))}
                </div>
              )}
              <ProjectLinks project={project} />
            </article>
          ))}
        </div>
      </section>
    );
  }

  if (id === "pricing") {
    if (!card.pricing.length) return null;
    return (
      <section className="card-block">
        <h2 className="block-title">Services and prices</h2>
        <div className="pricing-lines">
          {card.pricing.map((item, index) => (
            <div className="price-line" key={`${item.title}-${index}`}>
              <strong>{item.title}</strong>
              <span>{item.price}</span>
              <p>{item.description}</p>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (id === "testimonials") {
    if (!card.testimonials.length) return null;
    return (
      <section className="card-block testimonial-section">
        <h2 className="block-title">Testimonials</h2>
        <div className="testimonial-grid">
          {card.testimonials.map((item, index) => (
            <blockquote key={`${item.name}-${index}`}>
              <Star size={18} />
              <p>{item.quote}</p>
              <footer>
                <strong>{item.name}</strong>
                <span>{item.role}</span>
              </footer>
            </blockquote>
          ))}
        </div>
      </section>
    );
  }

  if (id === "lead") {
    return <ClientLeadForm card={card} />;
  }

  if (id === "qr") {
    return (
      <section className="card-block qr-block">
        <div className="qr-panel public-qr">
          <QRCodeSVG value={qrValue} size={132} fgColor={safeColor(card.qr_color, "#0f172a")} imageSettings={qrLogo(card)} />
          <div>
            <h3>Share by QR</h3>
            <a className="text-link" href={publicUrl} target="_blank" rel="noreferrer">
              {publicUrl.replace(/^https?:\/\//, "")}
              <ExternalLink size={15} />
            </a>
          </div>
        </div>
      </section>
    );
  }

  return null;
}

function ClientLeadForm({ card }: { card: DevCard }) {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSending(true);
    setStatus("");
    setError("");
    try {
      await DevCardApi.submitLead(card.slug, { name, contact, message, source: "public-card" });
      setName("");
      setContact("");
      setMessage("");
      setStatus("Request sent. The card owner will get a Telegram notification.");
      trackCardClick(card);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot send request");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="lead-card">
      <div className="section-mini-title">
        <MessageCircle size={18} />
        <h2>Send client request</h2>
      </div>
      <form onSubmit={submit}>
        <div className="two-col">
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" required minLength={2} />
          <input value={contact} onChange={(event) => setContact(event.target.value)} placeholder="Telegram, email or phone" required minLength={2} />
        </div>
        <textarea value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Project, budget, timeline" rows={4} />
        <button className="primary-button" type="submit" disabled={sending}>
          {sending ? <Loader2 className="spin" size={17} /> : <Send size={17} />}
          Send request
        </button>
      </form>
      {(status || error) && <p className={error ? "error-text" : "success-text"}>{error || status}</p>}
    </section>
  );
}

function StatusLight({ live = false, label }: { live?: boolean; label?: string }) {
  return (
    <span className={live ? "status-light is-live" : "status-light"}>
      <span className="status-dot" aria-hidden="true" />
      {label ?? (live ? "Live" : "Draft")}
    </span>
  );
}

function CardSwitcher({
  cards,
  activeId,
  onSelect,
  onCreate
}: {
  cards: DevCard[];
  activeId: number;
  onSelect: (card: DevCard) => void;
  onCreate: () => void;
}) {
  return (
    <section className="card-switcher">
      <div className="switcher-title">
        <Layers size={18} />
        <span>{cards.length} card{cards.length === 1 ? "" : "s"}</span>
      </div>
      <div className="switcher-list">
        {cards.map((item) => (
          <button
            className={item.id === activeId ? "switcher-chip active" : "switcher-chip"}
            key={item.id}
            type="button"
            onClick={() => onSelect(item)}
          >
            <span>{item.display_name}</span>
            <small>/{item.slug}</small>
          </button>
        ))}
        <button className="secondary-button" type="button" onClick={onCreate}>
          <Plus size={16} />
          New card
        </button>
      </div>
    </section>
  );
}

function OnboardingPanel({ card, completion }: { card: DevCard; completion: number }) {
  const steps = onboardingSteps(card);
  return (
    <section className="onboarding-panel">
      <div className="completion-ring" style={{ "--completion": `${completion}%` } as React.CSSProperties}>
        <strong>{completion}%</strong>
        <span>filled</span>
      </div>
      <div className="onboarding-copy">
        <h2>Fill 5 steps</h2>
        <p>Complete the card enough that a client can understand who you are, what you build, and how to contact you.</p>
      </div>
      <div className="onboarding-steps">
        {steps.map((step) => (
          <span className={step.done ? "step-chip done" : "step-chip"} key={step.label}>
            {step.done ? <Check size={15} /> : <span className="step-dot" />}
            {step.label}
          </span>
        ))}
      </div>
    </section>
  );
}

function StatStrip({ card, completion, publicMode = false }: { card: DevCard; completion: number; publicMode?: boolean }) {
  return (
    <section className={publicMode ? "stat-strip public-stat-strip" : "stat-strip"}>
      <div>
        <Eye size={17} />
        <strong>{card.view_count}</strong>
        <span>views</span>
      </div>
      <div>
        <MousePointerClick size={17} />
        <strong>{card.click_count}</strong>
        <span>clicks</span>
      </div>
      <div>
        <QrCode size={17} />
        <strong>{card.qr_scan_count}</strong>
        <span>QR scans</span>
      </div>
      {!publicMode && (
        <div>
          <Percent size={17} />
          <strong>{completion}%</strong>
          <span>complete</span>
        </div>
      )}
    </section>
  );
}

function HistoryPanel({ history }: { history: DevCardHistory[] }) {
  return (
    <section className="history-panel">
      <div className="section-mini-title">
        <History size={18} />
        <h2>Change history</h2>
      </div>
      {history.length === 0 ? (
        <p className="muted">No saved changes yet.</p>
      ) : (
        <div className="history-list">
          {history.slice(0, 6).map((entry) => (
            <div className="history-item" key={entry.id}>
              <strong>{entry.event}</strong>
              <span>{new Date(entry.created_at).toLocaleString()}</span>
              <small>{Number(entry.snapshot.completion_percent || 0)}% complete</small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function ProjectLinks({ project }: { project: ProjectItem }) {
  const links = [
    { href: project.github_url, label: "GitHub", icon: <Github size={15} /> },
    { href: project.demo_url || project.url, label: "Demo", icon: <ExternalLink size={15} /> },
    { href: project.video_url, label: "Video", icon: <PlayCircle size={15} /> }
  ].filter((item) => Boolean(item.href && item.href !== "https://"));

  if (!links.length) return null;

  return (
    <div className="project-links">
      {links.map((item) => (
        <a href={item.href || "#"} key={item.label} target="_blank" rel="noreferrer">
          {item.icon}
          {item.label}
        </a>
      ))}
    </div>
  );
}

function ProfilePreview({
  card,
  publicUrl,
  compact = false,
  exportRef,
  trackClicks = false
}: {
  card: DevCard;
  publicUrl: string;
  compact?: boolean;
  exportRef?: React.RefObject<HTMLElement>;
  trackClicks?: boolean;
}) {
  const slug = card.subdomain ? `${card.subdomain}.vexory.xyz` : `vexory.xyz/u/${card.slug}`;
  return (
    <article
      className={`${compact ? "profile-card compact" : "profile-card"} theme-${normalizeTheme(card.theme)} card-style-${normalizeCardStyle(
        card.card_style
      )} ${isDarkColor(safeColor(card.background_color, "#ffffff")) ? "is-dark" : "is-light"}`}
      ref={exportRef}
      style={cardStyle(card)}
    >
      {card.cover_url && !compact && <img className="profile-cover" src={card.cover_url} alt="" crossOrigin="anonymous" />}
      <div className="profile-top">
        <div className="profile-head">
          <div className="avatar">
            {card.avatar_url ? <img src={card.avatar_url} alt="" crossOrigin="anonymous" /> : initials(card.display_name)}
          </div>
          <div>
            <h3>{card.display_name}</h3>
            <p>{card.headline}</p>
          </div>
        </div>
        <StatusLight live={card.is_public} />
      </div>
      {card.available_for_work && (
        <div className="availability-pill">
          <Briefcase size={14} />
          <span>{card.availability_note}</span>
        </div>
      )}
      <p className="profile-bio">{card.bio}</p>
      <div className="skill-list">
        {card.skills.slice(0, compact ? 5 : 8).map((skill) => (
          <span key={skill}>{skill}</span>
        ))}
      </div>
      <div className="profile-links">
        {card.github_url && (
          <a href={card.github_url} target="_blank" rel="noreferrer" aria-label="GitHub" onClick={() => trackClicks && trackCardClick(card)}>
            <Github size={18} />
          </a>
        )}
        {card.telegram_url && (
          <a href={card.telegram_url} target="_blank" rel="noreferrer" aria-label="Telegram" onClick={() => trackClicks && trackCardClick(card)}>
            <MessageCircle size={18} />
          </a>
        )}
        {card.website_url && (
          <a href={card.website_url} target="_blank" rel="noreferrer" aria-label="Website" onClick={() => trackClicks && trackCardClick(card)}>
            <ExternalLink size={18} />
          </a>
        )}
        {card.contact_email && (
          <a href={`mailto:${card.contact_email}`} aria-label="Email" onClick={() => trackClicks && trackCardClick(card)}>
            <Mail size={18} />
          </a>
        )}
        {card.whatsapp_url && (
          <a href={card.whatsapp_url} target="_blank" rel="noreferrer" aria-label="WhatsApp" onClick={() => trackClicks && trackCardClick(card)}>
            <Phone size={18} />
          </a>
        )}
        {card.linkedin_url && (
          <a href={card.linkedin_url} target="_blank" rel="noreferrer" aria-label="LinkedIn" onClick={() => trackClicks && trackCardClick(card)}>
            <LinkIcon size={18} />
          </a>
        )}
      </div>
      {!compact && card.projects.some((project) => project.image_url) && (
        <div className="preview-gallery">
          {card.projects
            .filter((project): project is ProjectItem & { image_url: string } => Boolean(project.image_url))
            .slice(0, 3)
            .map((project) => (
              <img key={project.title} src={project.image_url} alt="" crossOrigin="anonymous" />
            ))}
        </div>
      )}
      {!compact && card.testimonials[0] && <p className="preview-quote">"{card.testimonials[0].quote}"</p>}
      <div className="card-foot">
        <div className="card-foot-meta">
          <span className="card-slug">{slug}</span>
          <span className="card-views">{card.view_count} views</span>
        </div>
        {!compact && <QRCodeSVG className="card-qr" value={publicUrl} size={62} fgColor={card.qr_color} imageSettings={qrLogo(card, 16)} />}
      </div>
    </article>
  );
}

function TextField({
  label,
  value,
  onChange,
  wide = false
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  wide?: boolean;
}) {
  return (
    <label className={wide ? "field wide" : "field"}>
      {label}
      <input value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function ImageField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const onFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const { url } = await DevCardApi.uploadImage(file);
      onChange(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <label className="field wide image-field">
      {label}
      <div className="image-field-row">
        <input value={value} placeholder="https://… or upload a file" onChange={(event) => onChange(event.target.value)} />
        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={onFile} />
        <button type="button" className="upload-btn" onClick={() => inputRef.current?.click()} disabled={busy}>
          {busy ? <Loader2 className="spin" size={15} /> : <UploadCloud size={15} />}
          Upload
        </button>
        {value && (
          <button type="button" className="upload-btn ghost" onClick={() => onChange("")} aria-label="Clear image">
            <Trash2 size={15} />
          </button>
        )}
      </div>
      {error && <span className="field-note bad">{error}</span>}
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
  allowEmpty = false,
  onClear
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allowEmpty?: boolean;
  onClear?: () => void;
}) {
  return (
    <label className="field color-field">
      {label}
      <span>
        <input type="color" value={safeColor(value)} onChange={(event) => onChange(event.target.value)} />
        <input value={value} placeholder={allowEmpty ? "auto" : ""} onChange={(event) => onChange(event.target.value)} />
        {allowEmpty && value && onClear && (
          <button type="button" className="color-clear" onClick={onClear} aria-label={`Reset ${label}`}>
            ×
          </button>
        )}
      </span>
    </label>
  );
}

function ArrayEditor<T>({
  title,
  items,
  onChange,
  render,
  create
}: {
  title: string;
  items: T[];
  onChange: (items: T[]) => void;
  render: (item: T, index: number, update: (index: number, item: T) => void, remove: (index: number) => void) => JSX.Element;
  create: () => T;
}) {
  const update = (index: number, item: T) => onChange(items.map((current, currentIndex) => (currentIndex === index ? item : current)));
  const remove = (index: number) => onChange(items.filter((_, currentIndex) => currentIndex !== index));
  return (
    <section className="array-section">
      <div className="array-header">
        <h2>{title}</h2>
        <button className="secondary-button" type="button" onClick={() => onChange([...items, create()])}>
          <Plus size={16} />
          Add
        </button>
      </div>
      <div className="array-list">
        {items.map((item, index) => (
          <div key={index}>{render(item, index, update, remove)}</div>
        ))}
      </div>
    </section>
  );
}

function ProjectPortfolioEditor({
  projects,
  publicUrl,
  githubUsername,
  importing,
  onGithubUsername,
  onImportGithub,
  onChange
}: {
  projects: ProjectItem[];
  publicUrl: string;
  githubUsername: string;
  importing: boolean;
  onGithubUsername: (value: string) => void;
  onImportGithub: () => void;
  onChange: (items: ProjectItem[]) => void;
}) {
  const update = (index: number, item: ProjectItem) => onChange(projects.map((current, currentIndex) => (currentIndex === index ? item : current)));
  const remove = (index: number) => onChange(projects.filter((_, currentIndex) => currentIndex !== index));
  const add = () =>
    onChange([
      ...projects,
      normalizeProject({
        title: "New project",
        category: "frontend",
        description: "What changed for the client or user.",
        url: "https://",
        demo_url: "https://",
        github_url: "",
        video_url: "",
        image_url: "",
        tech_tags: ["React"],
        changelog: ["Initial release"],
        featured: false,
        is_private: false
      })
    ]);

  return (
    <section className="array-section portfolio-editor">
      <div className="array-header portfolio-header">
        <div>
          <h2>Projects and portfolio</h2>
          <p>Categories, private links, tech tags, changelog and GitHub import.</p>
        </div>
        <button className="secondary-button" type="button" onClick={add}>
          <Plus size={16} />
          Add
        </button>
      </div>
      <div className="github-import">
        <Github size={18} />
        <input value={githubUsername} placeholder="GitHub username" onChange={(event) => onGithubUsername(event.target.value)} />
        <button className="primary-button" type="button" disabled={importing || !githubUsername.trim()} onClick={onImportGithub}>
          {importing ? <Loader2 className="spin" size={16} /> : <UploadCloud size={16} />}
          Import
        </button>
      </div>
      <div className="array-list portfolio-list">
        {projects.map((project, index) => (
          <ProjectFields
            key={`${project.title}-${index}`}
            project={normalizeProject(project)}
            index={index}
            publicUrl={publicUrl}
            update={update}
            remove={remove}
          />
        ))}
      </div>
    </section>
  );
}

function ProjectFields({
  project,
  index,
  publicUrl,
  update,
  remove
}: {
  project: ProjectItem;
  index: number;
  publicUrl: string;
  update: (index: number, item: ProjectItem) => void;
  remove: (index: number) => void;
}) {
  const privateUrl = project.is_private && project.private_key ? projectPrivateUrl(publicUrl, project.private_key) : "";
  return (
    <div className={project.featured ? "stacked-item project-editor-card featured" : "stacked-item project-editor-card"}>
      <div className="project-editor-top">
        <input value={project.title} onChange={(event) => update(index, { ...project, title: event.target.value })} />
        <select value={project.category || "frontend"} onChange={(event) => update(index, { ...project, category: event.target.value })}>
          {projectCategories.map((category) => (
            <option value={category} key={category}>
              {category}
            </option>
          ))}
        </select>
      </div>
      <textarea
        value={project.description}
        rows={2}
        onChange={(event) => update(index, { ...project, description: event.target.value })}
      />
      <div className="three-col">
        <input
          value={project.github_url || ""}
          placeholder="GitHub URL"
          onChange={(event) => update(index, { ...project, github_url: event.target.value })}
        />
        <input
          value={project.demo_url || project.url || ""}
          placeholder="Demo URL"
          onChange={(event) => update(index, { ...project, demo_url: event.target.value, url: event.target.value })}
        />
        <input
          value={project.video_url || ""}
          placeholder="Video URL"
          onChange={(event) => update(index, { ...project, video_url: event.target.value })}
        />
      </div>
      <div className="inline-item wide-inline">
        <input
          value={project.image_url || ""}
          placeholder="Screenshot URL"
          onChange={(event) => update(index, { ...project, image_url: event.target.value })}
        />
        <ImageIcon size={18} />
      </div>
      <div className="two-col wide-tags">
        <input
          value={(project.tech_tags || []).join(", ")}
          placeholder="Tech tags: React, FastAPI, PostgreSQL"
          onChange={(event) => update(index, { ...project, tech_tags: textToList(event.target.value) })}
        />
        <input
          value={(project.changelog || []).join("; ")}
          placeholder="Changelog: v1 launch; analytics"
          onChange={(event) => update(index, { ...project, changelog: textToList(event.target.value, /[;\n]+/) })}
        />
      </div>
      <div className="project-options">
        <label>
          <input type="checkbox" checked={Boolean(project.featured)} onChange={(event) => update(index, { ...project, featured: event.target.checked })} />
          Featured
        </label>
        <label>
          <input
            type="checkbox"
            checked={Boolean(project.is_private)}
            onChange={(event) => update(index, { ...project, is_private: event.target.checked, private_key: project.private_key || randomProjectKey() })}
          />
          Private link
        </label>
        {privateUrl && (
          <button className="text-link private-copy" type="button" onClick={() => copy(privateUrl)}>
            <Lock size={15} />
            Copy private URL
          </button>
        )}
      </div>
      <div className="inline-item">
        <input value={project.url} placeholder="Primary URL" onChange={(event) => update(index, { ...project, url: event.target.value })} />
        <button className="icon-button" type="button" onClick={() => remove(index)} aria-label="Remove project">
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}

function TestimonialFields({
  item,
  index,
  update,
  remove
}: {
  item: TestimonialItem;
  index: number;
  update: (index: number, item: TestimonialItem) => void;
  remove: (index: number) => void;
}) {
  return (
    <div className="stacked-item">
      <div className="two-col">
        <input value={item.name} onChange={(event) => update(index, { ...item, name: event.target.value })} />
        <input value={item.role} onChange={(event) => update(index, { ...item, role: event.target.value })} />
      </div>
      <div className="inline-item">
        <input value={item.quote} onChange={(event) => update(index, { ...item, quote: event.target.value })} />
        <button className="icon-button" type="button" onClick={() => remove(index)} aria-label="Remove testimonial">
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}

function PricingFields({
  item,
  index,
  update,
  remove
}: {
  item: PricingItem;
  index: number;
  update: (index: number, item: PricingItem) => void;
  remove: (index: number) => void;
}) {
  return (
    <div className="stacked-item">
      <div className="two-col">
        <input value={item.title} onChange={(event) => update(index, { ...item, title: event.target.value })} />
        <input value={item.price} onChange={(event) => update(index, { ...item, price: event.target.value })} />
      </div>
      <div className="inline-item">
        <input value={item.description} onChange={(event) => update(index, { ...item, description: event.target.value })} />
        <button className="icon-button" type="button" onClick={() => remove(index)} aria-label="Remove price">
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}

function Metric({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="metric">
      {icon}
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function LoadingScreen({ label, inline = false }: { label: string; inline?: boolean }) {
  return (
    <main className={inline ? "state-panel inline-state" : "state-panel"}>
      <Loader2 className="spin" size={24} />
      <p>{label}</p>
    </main>
  );
}

function StatePanel({ title, detail }: { title: string; detail: string }) {
  return (
    <main className="state-panel">
      <Shield size={28} />
      <h1>{title}</h1>
      <p>{detail}</p>
      <Link className="primary-button" to="/">
        Go home
        <ArrowRight size={18} />
      </Link>
    </main>
  );
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function slugInput(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/--+/g, "-")
    .replace(/^-+/, "");
}

function domainInput(value: string) {
  return value
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/[^a-z0-9.-]/g, "");
}

function subdomainInput(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/--+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 63);
}

function emptyToNull(value: string | null | undefined) {
  return value && value.trim() ? value.trim() : null;
}

function normalizeProjectCategory(value: string | undefined) {
  const category = value === "AI" ? "AI" : (value || "").toLowerCase();
  return projectCategories.includes(category as (typeof projectCategories)[number]) ? category : "frontend";
}

function textToList(value: string, splitter: RegExp = /[,\n]+/) {
  return value
    .split(splitter)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 12);
}

function randomProjectKey() {
  if (window.crypto?.getRandomValues) {
    const bytes = new Uint8Array(9);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(36).padStart(2, "0")).join("").slice(0, 16);
  }
  return Math.random().toString(36).slice(2, 14);
}

function projectPrivateUrl(publicUrl: string, key: string) {
  if (!publicUrl) return "";
  const joiner = publicUrl.includes("?") ? "&" : "?";
  return `${publicUrl}${joiner}project_key=${encodeURIComponent(key)}`;
}

function normalizeProject(project: ProjectItem): ProjectItem {
  const demoUrl = project.demo_url || project.url || "";
  return {
    title: project.title || "Untitled project",
    category: normalizeProjectCategory(project.category),
    description: project.description || "",
    url: project.url || demoUrl || project.github_url || "https://",
    github_url: project.github_url || null,
    demo_url: demoUrl || null,
    video_url: project.video_url || null,
    image_url: project.image_url || null,
    tech_tags: Array.isArray(project.tech_tags) ? project.tech_tags : [],
    changelog: Array.isArray(project.changelog) ? project.changelog : [],
    featured: Boolean(project.featured),
    is_private: Boolean(project.is_private),
    private_key: project.private_key || (project.is_private ? randomProjectKey() : null),
    private_unlocked: Boolean(project.private_unlocked)
  };
}

function sanitizeCard(card: DevCard) {
  return {
    ...card,
    slug: card.slug.replace(/-+$/g, "") || "creator",
    subdomain: subdomainInput(card.subdomain || "") || null,
    custom_domain: emptyToNull(card.custom_domain),
    theme: normalizeTheme(card.theme),
    page_template: normalizePageTemplate(card.page_template),
    font: normalizeFont(card.font),
    card_style: normalizeCardStyle(card.card_style),
    surface_color: isHexColor(card.surface_color) ? card.surface_color : null,
    text_color: isHexColor(card.text_color) ? card.text_color : null,
    layout: normalizeLayout(card.layout),
    avatar_url: emptyToNull(card.avatar_url),
    cover_url: emptyToNull(card.cover_url),
    github_url: emptyToNull(card.github_url),
    telegram_url: emptyToNull(card.telegram_url),
    website_url: emptyToNull(card.website_url),
    contact_email: emptyToNull(card.contact_email),
    whatsapp_url: emptyToNull(card.whatsapp_url),
    linkedin_url: emptyToNull(card.linkedin_url),
    qr_logo_url: emptyToNull(card.qr_logo_url),
    location: emptyToNull(card.location),
    primary_color: safeColor(card.primary_color),
    accent_color: safeColor(card.accent_color),
    background_color: safeColor(card.background_color),
    qr_color: safeColor(card.qr_color),
    availability_note: card.availability_note.trim() || "Available for selected projects",
    skills: card.skills.map((skill) => skill.trim()).filter(Boolean),
    projects: card.projects
      .filter((project) => project.title.trim())
      .map((project) => {
        const normalized = normalizeProject(project);
        return {
          title: normalized.title.trim(),
          category: normalizeProjectCategory(normalized.category),
          description: normalized.description.trim(),
          url: normalized.url.trim() || normalized.demo_url || normalized.github_url || "https://",
          github_url: emptyToNull(normalized.github_url),
          demo_url: emptyToNull(normalized.demo_url),
          video_url: emptyToNull(normalized.video_url),
          image_url: emptyToNull(normalized.image_url),
          tech_tags: normalized.tech_tags?.map((tag) => tag.trim()).filter(Boolean) || [],
          changelog: normalized.changelog?.map((entry) => entry.trim()).filter(Boolean) || [],
          featured: Boolean(normalized.featured),
          is_private: Boolean(normalized.is_private),
          private_key: normalized.is_private ? normalized.private_key || randomProjectKey() : normalized.private_key || null
        };
      }),
    pricing: card.pricing
      .filter((item) => item.title.trim())
      .map((item) => ({ ...item, title: item.title.trim(), price: item.price.trim(), description: item.description.trim() })),
    testimonials: card.testimonials
      .filter((item) => item.name.trim() || item.quote.trim())
      .map((item) => ({ name: item.name.trim(), role: item.role.trim(), quote: item.quote.trim() }))
  };
}

function coerceCard(card: DevCard): DevCard {
  return {
    ...card,
    subdomain: card.subdomain || null,
    custom_domain: card.custom_domain || null,
    theme: normalizeTheme(card.theme || "creator"),
    page_template: normalizePageTemplate(card.page_template),
    font: normalizeFont(card.font),
    card_style: normalizeCardStyle(card.card_style),
    surface_color: card.surface_color || null,
    text_color: card.text_color || null,
    layout: normalizeLayout(card.layout),
    avatar_url: card.avatar_url || null,
    cover_url: card.cover_url || null,
    contact_email: card.contact_email || null,
    whatsapp_url: card.whatsapp_url || null,
    linkedin_url: card.linkedin_url || null,
    primary_color: safeColor(card.primary_color || "#2563eb"),
    accent_color: safeColor(card.accent_color || "#16a34a"),
    background_color: safeColor(card.background_color || "#ffffff"),
    qr_color: safeColor(card.qr_color || "#0f172a"),
    qr_logo_url: card.qr_logo_url || null,
    available_for_work: card.available_for_work ?? true,
    availability_note: card.availability_note || "Available for selected projects",
    skills: Array.isArray(card.skills) ? card.skills : [],
    projects: Array.isArray(card.projects) ? card.projects.map(normalizeProject) : [],
    pricing: Array.isArray(card.pricing) ? card.pricing : [],
    testimonials: Array.isArray(card.testimonials) ? card.testimonials : [],
    hosted_site_enabled: Boolean(card.hosted_site_enabled),
    hosted_site_files: Array.isArray(card.hosted_site_files) ? card.hosted_site_files : [],
    view_count: card.view_count ?? 0,
    click_count: card.click_count ?? 0,
    qr_scan_count: card.qr_scan_count ?? 0,
    completion_percent: card.completion_percent ?? calculateCompletion(card),
    verified_profile: Boolean(card.verified_profile),
    favorite_count: card.favorite_count ?? 0,
    is_favorited: Boolean(card.is_favorited),
    weekly_score: card.weekly_score ?? 0
  };
}

async function copy(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function shareTextForCard(card: DevCard, publicUrl: string) {
  const skills = card.skills.slice(0, 5).join(", ");
  return [
    `${card.display_name} - ${card.headline}`,
    card.bio.slice(0, 220),
    skills ? `Skills: ${skills}` : "",
    card.available_for_work ? `Available: ${card.availability_note}` : "",
    publicUrl
  ]
    .filter(Boolean)
    .join("\n");
}

async function sharePublicCard(card: DevCard | null, publicUrl: string, text: string) {
  if (!card) return;
  const webApp = window.Telegram?.WebApp;
  if (navigator.share) {
    await navigator.share({ title: card.display_name, text, url: publicUrl });
    return;
  }
  if (webApp?.openTelegramLink) {
    webApp.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(publicUrl)}&text=${encodeURIComponent(text)}`);
    return;
  }
  await copy(text);
}

function telegramFeedback(type: "error" | "success" | "warning", message: string) {
  const webApp = window.Telegram?.WebApp;
  webApp?.HapticFeedback?.notificationOccurred?.(type);
  webApp?.showAlert?.(message);
}

function isPlatformHost(hostname: string) {
  return ["localhost", "127.0.0.1", "0.0.0.0", "::1", "vexory.xyz", "www.vexory.xyz"].includes(hostname.toLowerCase());
}

function onboardingSteps(card: DevCard) {
  return [
    { label: "Profile", done: Boolean(card.display_name && card.headline && card.bio) },
    { label: "Contacts", done: Boolean(card.telegram_url || card.github_url || card.website_url || card.contact_email) },
    { label: "Skills", done: card.skills.length >= 3 },
    { label: "Projects", done: card.projects.length > 0 },
    { label: "Prices", done: card.pricing.length > 0 }
  ];
}

function calculateCompletion(card: DevCard) {
  const checks = [
    Boolean(card.display_name),
    Boolean(card.headline),
    Boolean(card.bio),
    Boolean(card.avatar_url),
    Boolean(card.cover_url),
    Boolean(card.github_url || card.telegram_url || card.website_url || card.contact_email),
    card.skills.length > 0,
    card.projects.length > 0,
    card.pricing.length > 0,
    card.testimonials.length > 0
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

function trackCardClick(card: DevCard) {
  DevCardApi.trackClick(card.slug).catch(() => undefined);
}

function safeColor(value: string | null | undefined, fallback = "#2563eb") {
  return value && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : fallback;
}

function normalizeTheme(value: string) {
  return templateOptions.some((option) => option.value === value) ? value : "creator";
}

function normalizeCardStyle(value: string | null | undefined) {
  return cardStyleOptions.some((option) => option.value === value) ? (value as string) : "soft";
}

function normalizeFont(value: string | null | undefined) {
  return fontOptions.some((option) => option.value === value) ? (value as string) : "inter";
}

function fontStack(value: string | null | undefined) {
  return fontOptions.find((option) => option.value === value)?.stack || fontOptions[0].stack;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const value = hex.trim().replace(/^#/, "");
  const full = value.length === 3 ? value.split("").map((c) => c + c).join("") : value;
  if (!/^[0-9a-f]{6}$/i.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

// WCAG-ish relative luminance to decide readable text color for any background.
function isDarkColor(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance < 0.4;
}

function isHexColor(value: string | null | undefined): value is string {
  return Boolean(value && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim()));
}

function cardStyle(card: DevCard): React.CSSProperties {
  const primary = safeColor(card.primary_color);
  const accent = safeColor(card.accent_color, "#16a34a");
  const bg = safeColor(card.background_color, "#ffffff");
  const dark = isDarkColor(bg);
  const text = isHexColor(card.text_color) ? card.text_color : dark ? "#f5f7fc" : "#11131a";
  const muted = dark ? "color-mix(in srgb, var(--card-text) 64%, transparent)" : "color-mix(in srgb, var(--card-text) 58%, transparent)";
  const surface = isHexColor(card.surface_color)
    ? card.surface_color
    : dark
    ? `color-mix(in srgb, ${bg} 84%, #ffffff)`
    : `color-mix(in srgb, ${bg} 96%, ${primary})`;
  const line = dark ? "color-mix(in srgb, var(--card-text) 16%, transparent)" : "color-mix(in srgb, var(--card-text) 12%, transparent)";
  const chipBg = `color-mix(in srgb, ${primary} ${dark ? "26%" : "12%"}, ${dark ? "transparent" : "#ffffff"})`;
  const chipText = dark ? "var(--card-text)" : `color-mix(in srgb, ${primary} 72%, #000000)`;
  return {
    "--card-primary": primary,
    "--card-accent": accent,
    "--card-bg": bg,
    "--card-text": text,
    "--card-muted": muted,
    "--card-surface": surface,
    "--card-line": line,
    "--card-chip-bg": chipBg,
    "--card-chip-text": chipText,
    "--card-font": fontStack(card.font),
    "--card-radius": card.card_style === "sharp" ? "4px" : card.card_style === "glass" ? "18px" : "14px"
  } as React.CSSProperties;
}

function qrLogo(card: DevCard, size = 26) {
  if (!card.qr_logo_url) return undefined;
  return { src: card.qr_logo_url, height: size, width: size, excavate: true };
}

async function exportCard(element: HTMLElement, filename: string, format: "png" | "pdf") {
  const { toPng } = await import("html-to-image");
  const dataUrl = await toPng(element, {
    backgroundColor: "#ffffff",
    cacheBust: true,
    imagePlaceholder:
      "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
    pixelRatio: 2
  });

  if (format === "png") {
    const link = document.createElement("a");
    link.download = `${filename}.png`;
    link.href = dataUrl;
    link.click();
    return;
  }

  const { jsPDF } = await import("jspdf");
  const width = Math.max(element.offsetWidth, 360);
  const height = Math.max(element.offsetHeight, 520);
  const pdf = new jsPDF({ orientation: "portrait", unit: "px", format: [width, height] });
  pdf.addImage(dataUrl, "PNG", 0, 0, width, height);
  pdf.save(`${filename}.pdf`);
}

function updateSeo(card: DevCard, publicUrl: string) {
  const title = `${card.display_name} - ${card.headline}`;
  const description = card.bio || `${card.display_name} on DevCard`;
  document.title = title;
  setMeta("description", description);
  setMeta("og:title", title, "property");
  setMeta("og:description", description, "property");
  setMeta("og:url", publicUrl, "property");
  setMeta("twitter:card", "summary_large_image");
  if (card.cover_url) setMeta("og:image", card.cover_url, "property");

  let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.appendChild(canonical);
  }
  canonical.href = publicUrl;

  let jsonLd = document.querySelector<HTMLScriptElement>("#devcard-jsonld");
  if (!jsonLd) {
    jsonLd = document.createElement("script");
    jsonLd.type = "application/ld+json";
    jsonLd.id = "devcard-jsonld";
    document.head.appendChild(jsonLd);
  }
  jsonLd.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Person",
    name: card.display_name,
    url: publicUrl,
    image: card.avatar_url || card.cover_url || undefined,
    description,
    sameAs: [card.github_url, card.telegram_url, card.website_url, card.linkedin_url].filter(Boolean)
  });
}

function setMeta(key: string, value: string, attr: "name" | "property" = "name") {
  let element = document.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attr, key);
    document.head.appendChild(element);
  }
  element.content = value;
}

export default App;
