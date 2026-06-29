export type User = {
  id: number;
  email: string | null;
  username: string | null;
  telegram_id: number | null;
  telegram_username: string | null;
  name: string;
  avatar_url: string | null;
  role: "user" | "admin";
  is_banned: boolean;
  is_verified: boolean;
  telegram_activity_notifications_enabled: boolean;
  created_at: string;
};

export type ProjectItem = {
  title: string;
  category?: "bot" | "frontend" | "backend" | "AI" | "automation" | string;
  description: string;
  url: string;
  github_url?: string | null;
  demo_url?: string | null;
  video_url?: string | null;
  image_url?: string | null;
  tech_tags?: string[];
  changelog?: string[];
  featured?: boolean;
  is_private?: boolean;
  private_key?: string | null;
  private_unlocked?: boolean;
};

export type PricingItem = {
  title: string;
  price: string;
  description: string;
};

export type TestimonialItem = {
  name: string;
  role: string;
  quote: string;
};

export type LayoutSectionId =
  | "about"
  | "availability"
  | "links"
  | "skills"
  | "projects"
  | "pricing"
  | "testimonials"
  | "lead"
  | "qr";

export type LayoutBlock = {
  id: LayoutSectionId;
  visible: boolean;
};

export type HostedSiteFile = {
  path: string;
  content: string;
};

export type DevCard = {
  id: number;
  user_id: number;
  slug: string;
  subdomain: string | null;
  custom_domain: string | null;
  display_name: string;
  headline: string;
  bio: string;
  location: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  github_url: string | null;
  telegram_url: string | null;
  website_url: string | null;
  contact_email: string | null;
  whatsapp_url: string | null;
  linkedin_url: string | null;
  theme: string;
  page_template: string;
  font: string;
  card_style: string;
  primary_color: string;
  accent_color: string;
  background_color: string;
  surface_color: string | null;
  text_color: string | null;
  qr_color: string;
  qr_logo_url: string | null;
  available_for_work: boolean;
  availability_note: string;
  skills: string[];
  projects: ProjectItem[];
  pricing: PricingItem[];
  testimonials: TestimonialItem[];
  layout: LayoutBlock[];
  is_public: boolean;
  hosted_site_enabled: boolean;
  hosted_site_files: HostedSiteFile[];
  view_count: number;
  click_count: number;
  qr_scan_count: number;
  completion_percent: number;
  created_at: string;
  updated_at: string;
  public_url?: string;
  qr_url?: string;
  verified_profile?: boolean;
  favorite_count?: number;
  is_favorited?: boolean;
  weekly_score?: number;
};

export type CatalogFilters = {
  q?: string;
  filter?: string[];
  skill?: string;
  price?: string;
  language?: string;
  telegram?: string;
  verified?: boolean;
  favorites?: boolean;
  sort?: "top_week" | "updated" | "favorites";
};

export type DevCardHistory = {
  id: number;
  card_id: number;
  user_id: number;
  event: string;
  snapshot: Record<string, unknown>;
  created_at: string;
};

export type ClientLead = {
  id: number;
  card_id: number;
  user_id: number;
  name: string;
  contact: string;
  message: string;
  source: string;
  is_read: boolean;
  created_at: string;
};

export type ClientLeadPayload = {
  name: string;
  contact: string;
  message: string;
  source?: string;
};

export type TokenResponse = {
  access_token: string;
  token_type: "bearer";
  user: User;
};

export type WebCredentials = {
  username: string;
  password: string;
  login_url: string;
};

export type SubdomainCheck = {
  available: boolean;
  value: string | null;
  host?: string;
  reason?: string;
};

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        ready: () => void;
        expand: () => void;
        close: () => void;
        openLink?: (url: string) => void;
        openTelegramLink?: (url: string) => void;
        showAlert?: (message: string) => void;
        showConfirm?: (message: string, callback: (confirmed: boolean) => void) => void;
        HapticFeedback?: {
          notificationOccurred?: (type: "error" | "success" | "warning") => void;
          impactOccurred?: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
        };
        MainButton?: {
          text: string;
          setText?: (text: string) => void;
          show: () => void;
          hide: () => void;
          onClick?: (callback: () => void) => void;
          offClick?: (callback: () => void) => void;
        };
      };
    };
  }
}
