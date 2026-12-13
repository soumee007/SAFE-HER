import React, { useEffect, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, Bell, BookOpen, Camera, Check, ChevronRight,
  CircleHelp, Download, ExternalLink, FileText, Fingerprint, Globe2, Home, Image,
  HeartHandshake, LocateFixed, LockKeyhole, MapPin, MapPinned, Menu, MessageSquareWarning, Mic,
  Phone, Plus, Radar, Search, Send, Settings, ShieldAlert, ShieldCheck,
  Siren, Trash2, Users, X, ScanFace,
} from 'lucide-react';
import { AVAILABLE_LANGUAGES, SUPPORTED_LANGUAGES, hasTranslationCatalog, translate, useI18n, I18nProvider } from './i18n';
import DeepfakeLab, { readDeepfakeHistory } from './DeepfakeLab';
import './styles.css';

const navItems = [
  { id: 'dashboard', icon: Home },
  { id: 'operations', icon: Activity },
  { id: 'safe', icon: ShieldAlert, danger: true },
  { id: 'deepfake', icon: ScanFace },
  { id: 'guard', icon: Camera },
  { id: 'vault', icon: LockKeyhole },
  { id: 'graph', icon: Radar },
  { id: 'report', icon: Globe2 },
  { id: 'protection', icon: HeartHandshake },
  { id: 'research', icon: BookOpen },
  { id: 'diary', icon: HeartHandshake },
  { id: 'wellness', icon: HeartHandshake },
  { id: 'cases', icon: FileText },
  { id: 'contacts', icon: Users },
  { id: 'identity', icon: Fingerprint },
  { id: 'settings', icon: Settings },
];

type EvidenceRecord = {
  id: string;
  name: string;
  type: string;
  size: number;
  hash: string;
  created: string;
  category: string;
};

type TrustedContact = {
  id: string;
  name: string;
  phone: string;
  relation: string;
};

type DiaryEntry = {
  id: string;
  mood: string;
  text: string;
  createdAt: string;
  updatedAt: string;
  concern: 'normal' | 'possible-harassment' | 'serious-concern';
};

type IncidentDraft = {
  id: string;
  reference: string;
  jurisdiction: string;
  category: string;
  occurredAt: string;
  location: string;
  narrative: string;
  reporterName: string;
  evidenceIds: string[];
  createdAt: string;
  status: 'Draft - not submitted';
  reportingMode?: 'anonymous' | 'confidential';
};

const MAX_EVIDENCE_FILE_SIZE = 25 * 1024 * 1024;
const MAX_EVIDENCE_FILES = 10;

type RiskAssessment = {
  status: 'unavailable' | 'technical-check';
  indicators: string[];
  actions: string[];
};

type FileInspectionResponse = {
  result_type: string;
  detected_format: string;
  declared_type_matches: boolean;
  extension_matches: boolean | null;
  size_bytes: number;
  dimensions: { width: number; height: number } | null;
  warnings: string[];
  stored: boolean;
  model_connected: boolean;
  malware_scanner_connected: boolean;
  interpretation: string;
  detail?: string;
};

type ImageInspectionStatus = {
  status: string;
  max_file_bytes: number;
  supported_formats: string[];
  stored: boolean;
  model_connected: boolean;
  malware_scanner_connected: boolean;
};

type ApiHealthResponse = {
  api: string;
  database: string;
  ai_engine: string;
  police_integration: string;
};

type ApiModuleStatus = { id: string; status: string; capability: string };

type UserLocation = { lat: number; lon: number };

const browserHost = window.location.hostname || 'localhost';
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
  || (import.meta.env.DEV || window.location.protocol === 'https:' ? '' : `http://${browserHost}:8000`);
const SAFE_HER_LOGO_URL = `${import.meta.env.BASE_URL}safe-her-logo.jpeg`;
const CYBER_PORTAL_LOGO_URL = `${import.meta.env.BASE_URL}cyber-crime-reporting-portal.jpeg`;
const DELHI_POLICE_EMBLEM_URL = `${import.meta.env.BASE_URL}delhi-police-emblem.jpg`;
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const financialFraudCategory = 'Suspected financial fraud / account compromise';
const RTL_LANGUAGES = new Set(['ar', 'fa', 'ps', 'ur']);
const SPEECH_LOCALES: Record<string, string> = {
  en: 'en-IN', hi: 'hi-IN', bn: 'bn-IN', te: 'te-IN', mr: 'mr-IN', ta: 'ta-IN',
  ur: 'ur-PK', gu: 'gu-IN', kn: 'kn-IN', or: 'or-IN', pa: 'pa-IN', ml: 'ml-IN',
  as: 'as-IN', ne: 'ne-NP', si: 'si-LK', ar: 'ar-SA', 'zh-CN': 'zh-CN',
  'zh-TW': 'zh-TW', es: 'es-ES', fr: 'fr-FR', 'pt-BR': 'pt-BR', ru: 'ru-RU',
  ja: 'ja-JP', ko: 'ko-KR', de: 'de-DE', tr: 'tr-TR', id: 'id-ID',
  ms: 'ms-MY', th: 'th-TH', vi: 'vi-VN', sw: 'sw-KE', ha: 'ha-NG',
  yo: 'yo-NG', am: 'am-ET', fa: 'fa-IR', ps: 'ps-PK', uk: 'uk-UA',
  it: 'it-IT', nl: 'nl-NL', my: 'my-MM',
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function accountRequestError(error: unknown): string {
  if (error instanceof TypeError) {
    return 'The account request was interrupted or could not reach the SAFE HER API. Check your connection, then retry; the app will recheck your session when you return to this page.';
  }
  return error instanceof Error ? error.message : 'Account request failed. Please try again.';
}

const readStore = <T,>(key: string, fallback: T): T => {
  try {
    const stored = localStorage.getItem(key);
    return stored === null ? fallback : JSON.parse(stored) as T;
  } catch {
    return fallback;
  }
};

function App() {
  const [active, setActive] = useState('dashboard');
  const [language, setLanguage] = useState(() => {
    const saved = readStore('safeher-language', 'en');
    return AVAILABLE_LANGUAGES.some((item) => item.code === saved) ? saved : 'en';
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [activityOpen, setActivityOpen] = useState(false);
  const commandInputRef = useRef<HTMLInputElement | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>(() => readStore('nyra-evidence', []));
  const [contacts, setContacts] = useState<TrustedContact[]>(() =>
    readStore<TrustedContact[]>('nyra-contacts', []).filter((contact) => contact.id !== 'demo-1')
  );
  const [incidentDrafts, setIncidentDrafts] = useState<IncidentDraft[]>(() => readStore('nyra-incident-drafts', []));
  const [diaryEntries, setDiaryEntries] = useState<DiaryEntry[]>(() => readStore('safeher-diary', []));
  const [sosActive, setSosActive] = useState(false);
  const [reportPrefill, setReportPrefill] = useState('');
  const [reportCategoryPrefill, setReportCategoryPrefill] = useState('');

  useEffect(() => localStorage.setItem('nyra-evidence', JSON.stringify(evidence)), [evidence]);
  useEffect(() => localStorage.setItem('nyra-contacts', JSON.stringify(contacts)), [contacts]);
  useEffect(() => localStorage.setItem('nyra-incident-drafts', JSON.stringify(incidentDrafts)), [incidentDrafts]);
  useEffect(() => localStorage.setItem('safeher-diary', JSON.stringify(diaryEntries)), [diaryEntries]);
  useEffect(() => {
    localStorage.setItem('safeher-language', JSON.stringify(language));
    document.documentElement.lang = language;
    document.documentElement.dir = RTL_LANGUAGES.has(language) ? 'rtl' : 'ltr';
  }, [language]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (commandOpen) commandInputRef.current?.focus();
  }, [commandOpen]);
  useEffect(() => {
    function handleGlobalShortcuts(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setActivityOpen(false);
        setCommandOpen(true);
      }
      if (event.key === 'Escape') {
        setCommandOpen(false);
        setActivityOpen(false);
      }
    }
    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, []);

  function navigate(id: string) {
    setActive(id);
    setMenuOpen(false);
  }

  const pageTitle = navItems.some((item) => item.id === active) ? translate(language, `nav.${active}`) : 'SAFE HER';
  const activityItems = [
    ...incidentDrafts.map((draft) => ({
      id: draft.id,
      title: `${draft.reference} · ${draft.category}`,
      detail: `${draft.jurisdiction} · report draft`,
      created: draft.createdAt,
      destination: 'cases',
      icon: FileText,
    })),
    ...evidence.map((record) => ({
      id: record.id,
      title: record.name,
      detail: `${record.category} · local evidence record`,
      created: record.created,
      destination: 'vault',
      icon: LockKeyhole,
    })),
  ].sort((left, right) => Date.parse(right.created) - Date.parse(left.created)).slice(0, 6);
  const searchResults = [
    ...navItems.map((item) => ({
      id: item.id,
      title: translate(language, `nav.${item.id}`),
      detail: 'Open section',
      destination: item.id,
      icon: item.icon,
    })),
    ...incidentDrafts.map((draft) => ({
      id: `draft-${draft.id}`,
      title: `${draft.reference} · ${draft.category}`,
      detail: `${draft.jurisdiction} · local report draft`,
      destination: 'cases',
      icon: FileText,
    })),
    ...evidence.map((record) => ({
      id: `evidence-${record.id}`,
      title: record.name,
      detail: 'Local evidence record',
      destination: 'vault',
      icon: LockKeyhole,
    })),
  ].filter((item) => {
    const query = commandQuery.trim().toLowerCase();
    return !query || `${item.title} ${item.detail}`.toLowerCase().includes(query);
  }).slice(0, 10);

  return (
    <I18nProvider language={language}>
    <div className="nyra-shell">
      {menuOpen && <button className="mobile-backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-logo-frame"><img src={SAFE_HER_LOGO_URL} alt="SAFE HER logo" /></div>
          <div><b>SAFE HER</b><span>{translate(language, 'brand.tagline')}</span></div>
          <button className="close-menu" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={20} /></button>
        </div>
        <button className="safe-nav" onClick={() => navigate('safe')}><Siren size={20} /><span>{translate(language, 'sos.open')}</span></button>
        <nav aria-label="Primary navigation">
          {navItems.map((item) => (
            <button key={item.id} className={`nav-link ${active === item.id ? 'active' : ''} ${item.danger ? 'danger-nav' : ''}`} onClick={() => navigate(item.id)}>
              <item.icon size={17} /><span>{translate(language, `nav.${item.id}`)}</span>{active === item.id && <ChevronRight size={14} />}
            </button>
          ))}
        </nav>
        <div className="identity-card">
          <div className="avatar">SH</div>
          <div><b>{translate(language, 'brand.service')}</b><span>{translate(language, 'brand.notGovernment')}</span></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="menu-toggle" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={21} /></button>
          <div className="crumb"><span>SAFE HER</span><ChevronRight size={14} /><b>{pageTitle}</b></div>
          <div className="top-actions">
            <button className="command-trigger" onClick={() => { setActivityOpen(false); setCommandOpen(true); }} aria-label="Open global search and command palette" aria-keyshortcuts="Control+K Meta+K"><Search size={16} /><span>Search</span><kbd>Ctrl K</kbd></button>
            <label className="language-control">
              <span className="sr-only">{translate(language, 'language.label')}</span>
              <select aria-label={translate(language, 'language.label')} value={language} onChange={(event) => setLanguage(event.target.value)}>
                {SUPPORTED_LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.nativeName}{item.code === 'en' ? '' : hasTranslationCatalog(item.code) ? ' · translated draft' : ' · English fallback'}</option>)}
              </select>
            </label>
            <div className="activity-anchor">
              <button className="icon-button activity-trigger" aria-label="Open local activity" aria-expanded={activityOpen} aria-controls="activity-popover" onClick={() => { setCommandOpen(false); setActivityOpen((open) => !open); }}><Bell size={18} />{activityItems.length > 0 && <span>{activityItems.length}</span>}</button>
              {activityOpen && <section className="activity-popover" id="activity-popover" aria-label="Recent local activity">
                <div className="popover-heading"><div><b>Recent local activity</b><small>Saved on this device only</small></div><button className="icon-button" onClick={() => setActivityOpen(false)} aria-label="Close activity panel"><X size={15} /></button></div>
                {activityItems.length ? activityItems.map((item) => <button className="activity-entry" key={`${item.destination}-${item.id}`} onClick={() => { navigate(item.destination); setActivityOpen(false); }}><span><item.icon size={16} /></span><div><b>{item.title}</b><small>{item.detail}</small></div><ChevronRight size={14} /></button>) : <div className="activity-empty"><Bell size={20} /><b>No saved activity</b><span>Push alerts and automated notifications are not connected.</span></div>}
              </section>}
            </div>
            <button className="quick-sos" onClick={() => navigate('safe')}><Siren size={16} /> SOS</button>
            <button className="quick-exit" onClick={() => window.location.replace('about:blank')} aria-label="Quick exit to a blank page" title="Quick exit">Quick exit</button>
          </div>
        </header>

        <div className="page-content">
          <div className="service-masthead">
            <div className="service-masthead-brand">
              <span className="service-masthead-icon"><img src={SAFE_HER_LOGO_URL} alt="" /></span>
              <div><span className="service-masthead-eyebrow">{translate(language, 'service.eyebrow')}</span><strong>SAFE HER</strong></div>
            </div>
            <div className="service-masthead-status"><b>{translate(language, 'service.status')}</b><span>{translate(language, 'service.audience')}</span></div>
          </div>
          <div className="independent-banner"><ShieldCheck size={15} /><span>{translate(language, 'banner.independent')}</span></div>
          {language !== 'en' && <div className="translation-warning">{translate(language, 'language.warning')}</div>}
          {active === 'dashboard' && <Dashboard evidence={evidence} contacts={contacts} incidentDrafts={incidentDrafts} onNavigate={navigate} />}
          {active === 'operations' && <OperationsCenter evidence={evidence} incidentDrafts={incidentDrafts} onNavigate={navigate} onSelectCategory={setReportCategoryPrefill} />}
          {active === 'safe' && <SafePage contacts={contacts} sosActive={sosActive} setSosActive={setSosActive} setToast={setToast} setEvidence={setEvidence} onNavigate={navigate} />}
          {active === 'deepfake' && <DeepfakeLab setToast={setToast} />}
          {active === 'guard' && <ImageGuard setEvidence={setEvidence} setToast={setToast} onNavigate={navigate} onPrepareReport={setReportPrefill} />}
          {active === 'vault' && <Vault evidence={evidence} setEvidence={setEvidence} setToast={setToast} />}
          {active === 'graph' && <ThreatGraph incidentDrafts={incidentDrafts} evidence={evidence} onNavigate={navigate} />}
          {active === 'report' && <Reporting evidence={evidence} setEvidence={setEvidence} incidentDrafts={incidentDrafts} setIncidentDrafts={setIncidentDrafts} reportPrefill={reportPrefill} reportCategoryPrefill={reportCategoryPrefill} clearReportPrefill={() => setReportPrefill('')} clearCategoryPrefill={() => setReportCategoryPrefill('')} />}
          {active === 'protection' && <ProtectionCenter onNavigate={navigate} onSelectCategory={setReportCategoryPrefill} />}
          {active === 'research' && <ResearchHub onNavigate={navigate} />}
          {active === 'diary' && <SafetyDiary entries={diaryEntries} setEntries={setDiaryEntries} onNavigate={navigate} />}
          {active === 'wellness' && <HerWellness diaryEntries={diaryEntries} onNavigate={navigate} />}
          {active === 'cases' && <CasesPage incidentDrafts={incidentDrafts} setIncidentDrafts={setIncidentDrafts} evidence={evidence} onNavigate={navigate} />}
          {active === 'contacts' && <TrustedContacts contacts={contacts} setContacts={setContacts} setToast={setToast} />}
          {active === 'identity' && <IdentityPage onNavigate={navigate} />}
          {active === 'settings' && <SettingsPage />}
        </div>
      </main>
      {commandOpen && <div className="command-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) { setCommandOpen(false); setCommandQuery(''); } }}>
        <section className="command-dialog" role="dialog" aria-modal="true" aria-labelledby="command-title">
          <div className="command-search-row"><Search size={19} /><input ref={commandInputRef} value={commandQuery} onChange={(event) => setCommandQuery(event.target.value)} placeholder="Search pages and saved local records…" aria-label="Search pages and local records" /><kbd>ESC</kbd><button className="icon-button" onClick={() => { setCommandOpen(false); setCommandQuery(''); }} aria-label="Close search"><X size={16} /></button></div>
          <h2 className="sr-only" id="command-title">Search pages and saved local records</h2>
          <div className="command-results" role="group" aria-label="Search results">
            {searchResults.length ? searchResults.map((item) => <button className="command-result" key={item.id} onClick={() => { navigate(item.destination); setCommandOpen(false); setCommandQuery(''); }}><span><item.icon size={16} /></span><div><b>{item.title}</b><small>{item.detail}</small></div><ChevronRight size={14} /></button>) : <div className="command-empty">No matching sections or locally saved records.</div>}
          </div>
          <footer className="command-footer"><span>Search is limited to this app and records stored in this browser.</span><span><kbd>Ctrl</kbd> + <kbd>K</kbd> to reopen</span></footer>
        </section>
      </div>}
      {toast && <div className="toast"><Check size={17} />{toast}</div>}
    </div>
    </I18nProvider>
  );
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="page-heading">
      <div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>
      {action}
    </div>
  );
}

function LocalProfileChart({ incidentCount, evidenceCount, contactCount }: {
  incidentCount: number;
  evidenceCount: number;
  contactCount: number;
}) {
  const total = incidentCount + evidenceCount + contactCount;
  const incidentEnd = total ? (incidentCount / total) * 100 : 0;
  const evidenceEnd = total ? incidentEnd + (evidenceCount / total) * 100 : 0;
  const chartBackground = total
    ? `conic-gradient(#54d9ec 0 ${incidentEnd}%, #67d9ae ${incidentEnd}% ${evidenceEnd}%, #9c83ff ${evidenceEnd}% 100%)`
    : 'conic-gradient(#263945 0 100%)';

  return (
    <div className="local-profile-chart">
      <div
        className="profile-pie"
        role="img"
        aria-label={`Local profile: ${incidentCount} report drafts, ${evidenceCount} evidence records, ${contactCount} trusted contacts`}
        style={{ background: chartBackground }}
      >
        <div><b>{total}</b><span>local items</span></div>
      </div>
      <div className="profile-legend" aria-label="Local profile chart legend">
        <div><i className="legend-reports" /><span><b>{incidentCount}</b>Report drafts</span></div>
        <div><i className="legend-evidence" /><span><b>{evidenceCount}</b>Evidence records</span></div>
        <div><i className="legend-contacts" /><span><b>{contactCount}</b>Trusted contacts</span></div>
      </div>
    </div>
  );
}

function Dashboard({ evidence, contacts, incidentDrafts, onNavigate }: {
  evidence: EvidenceRecord[];
  contacts: TrustedContact[];
  incidentDrafts: IncidentDraft[];
  onNavigate: (id: string) => void;
}) {
  const deepfakeScans = readDeepfakeHistory();
  const inconclusiveScans = deepfakeScans.filter((scan) => scan.verdict === 'inconclusive').length;
  return <>
    <div className="welcome-row">
      <div><span className="eyebrow">PERSONAL SAFETY WORKSPACE</span><h1>Your safety workspace <span>•</span></h1><p>Choose an on-device safety tool, prepare an anonymous report, or preserve non-sensitive evidence.</p></div>
      <button className="button secondary" onClick={() => onNavigate('settings')}><ShieldCheck size={17} /> Privacy check</button>
    </div>
    <section className="safe-hero">
      <div className="hero-3d" aria-hidden="true"><div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" /><div className="hero-shield"><ShieldCheck size={36} /></div><span className="hero-star star-one" /><span className="hero-star star-two" /></div>
      <div className="safe-copy"><span>SAFE HER · ON-DEVICE SAFETY</span><h2>One-tap protection</h2><p>Voice control, user-initiated emergency calls, trusted-contact shortcuts and reporting guidance.</p><button className="sos-button" onClick={() => onNavigate('safe')}><Siren size={18} /> OPEN SAFE HER SOS</button></div>
      <div className="safe-status"><span><i /> PROTOTYPE</span><small>Location sharing: OFF</small></div>
    </section>
    <section className="metric-grid">
      <Metric icon={FileText} value={String(incidentDrafts.length)} label="Cases on this device" trend="User-created drafts" />
      <Metric icon={ScanFace} value={String(deepfakeScans.length)} label="Deepfake scans" trend={`${inconclusiveScans} recorded as inconclusive`} danger={false} />
      <Metric icon={LockKeyhole} value={String(evidence.length)} label="Evidence records" trend="Local prototype" />
      <Metric icon={Send} value={String(incidentDrafts.length)} label="Report drafts" trend="Not submitted" />
    </section>
    <div className="dashboard-grid">
      <section className="panel incident-panel">
        <div className="panel-heading"><div><span className="eyebrow">RECENT ACTIVITY</span><h2>Incident timeline</h2></div><button className="text-button" onClick={() => onNavigate('report')}>View all <ChevronRight size={14} /></button></div>
        <Timeline drafts={incidentDrafts} evidence={evidence} onNavigate={onNavigate} />
      </section>
      <section className="panel live-panel">
        <div className="panel-heading"><div><span className="eyebrow">LOCAL SAFETY SNAPSHOT</span><h2>On-device profile</h2></div><span className="live-badge"><i /> PRIVATE</span></div>
        <LocalProfileChart incidentCount={incidentDrafts.length} evidenceCount={evidence.length} contactCount={contacts.length} />
        <div className="profile-location-status"><LocateFixed size={16} /><div><b>Live location sharing</b><span>Consent required · currently off</span></div></div>
        <button className="button full" onClick={() => onNavigate('contacts')}><Users size={16} /> Manage trusted contacts</button>
      </section>
    </div>
    <section className="panel quick-panel">
      <div className="panel-heading"><div><span className="eyebrow">QUICK ACTIONS</span><h2>Protect in one step</h2></div></div>
      <div className="quick-grid">
        <QuickAction icon={ScanFace} title="Real-time deepfake scan" copy="Analyze a photo, video or live camera frame by frame" onClick={() => onNavigate('deepfake')} />
        <QuickAction icon={Camera} title="Review media" copy="Check file properties and preserve evidence" onClick={() => onNavigate('guard')} />
        <QuickAction icon={FileText} title="Preserve evidence" copy="Create a local SHA-256 integrity record" onClick={() => onNavigate('vault')} />
        <QuickAction icon={Globe2} title="Find reporting channel" copy="Review official options for your jurisdiction" onClick={() => onNavigate('report')} />
        <QuickAction icon={Radar} title="View threat graph" copy="Review relationships labeled as unverified" onClick={() => onNavigate('graph')} />
        <QuickAction icon={FileText} title="Prepare incident / FIR aid" copy="Draft facts for review; not an FIR or submission" onClick={() => onNavigate('report')} />
        <QuickAction icon={Activity} title="Operations center" copy="Review saved reports; no live fraud feed" onClick={() => onNavigate('operations')} />
      </div>
    </section>
  </>;
}

function OperationsCenter({ evidence, incidentDrafts, onNavigate, onSelectCategory }: {
  evidence: EvidenceRecord[];
  incidentDrafts: IncidentDraft[];
  onNavigate: (id: string) => void;
  onSelectCategory: (category: string) => void;
}) {
  const financialDrafts = incidentDrafts.filter((draft) => draft.category === financialFraudCategory);
  const latestDeepfake = readDeepfakeHistory()[0];
  const [apiHealth, setApiHealth] = useState<ApiHealthResponse | null>(null);
  const [apiModules, setApiModules] = useState<ApiModuleStatus[]>([]);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    const controller = new AbortController();

    async function loadServiceStatus() {
      const [healthResponse, modulesResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/api/v1/health`, { signal: controller.signal }),
        fetch(`${API_BASE_URL}/api/v1/modules`, { signal: controller.signal }),
      ]);
      const [healthPayload, modulesPayload] = await Promise.all([
        healthResponse.json() as Promise<ApiHealthResponse & { detail?: string }>,
        modulesResponse.json() as Promise<{ modules: ApiModuleStatus[] }>,
      ]);
      if (!healthResponse.ok) throw new Error(healthPayload.detail || `Health check failed (${healthResponse.status})`);
      if (!modulesResponse.ok) throw new Error(`Module status check failed (${modulesResponse.status})`);
      setApiHealth(healthPayload);
      setApiModules(modulesPayload.modules);
    }

    loadServiceStatus().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setApiError(error instanceof Error ? error.message : 'Backend status check failed');
    });

    return () => controller.abort();
  }, []);

  function prepareFinancialReport() {
    onSelectCategory(financialFraudCategory);
    onNavigate('report');
  }

  function getModuleStatusLabel(status: string) {
    if (status === 'prototype_local') return 'ACTIVE LOCALLY';
    if (status === 'available') return 'ACTIVE';
    if (status === 'report_preparation_only') return 'REPORT PREP ACTIVE';
    if (status === 'basic_properties_only') return 'TECHNICAL CHECK ACTIVE';
    if (status === 'official_links_only') return 'OFFICIAL LINKS ACTIVE';
    return 'PROVIDER REQUIRED';
  }

  return <>
    <PageHeading
      eyebrow="LOCAL OPERATIONS · PROTOTYPE"
      title="Safety operations center"
      description="Review reports and evidence saved in this browser. No live fraud feed, bank connection, AI risk score, or account-locking service is connected."
      action={<button className="button primary" onClick={prepareFinancialReport}><FileText size={16} /> Prepare fraud report</button>}
    />
    <div className="operations-status"><span><i /> LOCAL DATA ONLY</span><span>Live fraud alerts: unavailable</span><span>External account actions: unavailable</span></div>
    <section className="metric-grid">
      <Metric icon={FileText} value={String(incidentDrafts.length)} label="Saved report drafts" trend="User-created · not submitted" />
      <Metric icon={ShieldAlert} value={String(financialDrafts.length)} label="Financial concerns" trend="User-selected category" />
      <Metric icon={LockKeyhole} value={String(evidence.length)} label="Evidence records" trend="Local metadata / hashes" />
      <Metric icon={Activity} value={latestDeepfake ? `${latestDeepfake.score}%` : '—'} label="Latest deepfake score" trend={latestDeepfake ? latestDeepfake.source : 'Run a scan in Deepfake Lab'} danger={Boolean(latestDeepfake && latestDeepfake.score >= 65)} />
    </section>
    <div className="dashboard-grid">
      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">USER-SAVED QUEUE</span><h2>Reports for your review</h2></div><button className="text-button" onClick={() => onNavigate('cases')}>Open drafts <ChevronRight size={14} /></button></div>
        {incidentDrafts.length ? <div className="operations-queue">{incidentDrafts.slice(0, 8).map((draft) => <article className="operations-queue-item" key={draft.id}><span className="operations-item-icon"><FileText size={17} /></span><div><b>{draft.category}</b><small>{draft.reference} · {draft.jurisdiction} · {new Date(draft.createdAt).toLocaleString()}</small></div><span className="draft-badge">USER DRAFT</span></article>)}</div> : <div className="empty-result operations-empty"><Radar size={32} /><b>No saved reports</b><span>Only reports you explicitly save on this device appear here. No alerts are generated or inferred.</span></div>}
      </section>
      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">ACCOUNT SAFETY</span><h2>If you suspect payment fraud</h2></div></div>
        <div className="operations-guidance"><b>Contact your bank directly</b><span>Use the number on your card or the bank’s official app/site to report an unauthorized transaction and ask about securing your account.</span></div>
        <div className="operations-guidance"><b>Keep credentials private</b><span>Do not enter passwords, PINs, or OTPs in SAFE HER or share them with callers or message senders.</span></div>
        <div className="demo-note"><CircleHelp size={16} /><span><b>No account lockdown</b>SAFE HER cannot monitor transfers, freeze cards, reverse payments, or contact a bank for you.</span></div>
      </section>
    </div>
    <section className="panel operations-health">
      <div className="panel-heading"><div><span className="eyebrow">LIVE API STATUS</span><h2>Backend and modules</h2></div></div>
      {apiHealth ? <>
        <div className="detail-row"><span>API</span><b>{apiHealth.api}</b></div>
        <div className="detail-row"><span>Database</span><b>{apiHealth.database}</b></div>
        {apiModules.map((module) => <div className="module-status-row" key={module.id}><div className="detail-row"><span>{module.id.replace(/_/g, ' ')}</span><b className={module.status === 'provider_required' ? 'module-status-required' : 'module-status-active'}>{getModuleStatusLabel(module.status)}</b></div><small>{module.capability}</small></div>)}
      </> : <div className="demo-note"><CircleHelp size={16} /><span><b>{apiError ? 'Backend unavailable' : 'Checking backend'}</b>{apiError || 'Contacting the local API health endpoint…'}</span></div>}
    </section>
  </>;
}

type CommunityPlace = {
  id: string;
  category: string;
  area: string;
  rating: number;
  notes: string;
  createdAt: string;
};

const inclusivePlaceCategories = [
  'Gender-inclusive washroom',
  'Trans-inclusive clinic / hospital',
  'Garima Greh / shelter resource',
  'Transit stop / route note',
];

function ResearchHub({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [researchLevel, setResearchLevel] = useState('prototype');
  const [places, setPlaces] = useState<CommunityPlace[]>(() => readStore('safeher-community-places', []));
  const [category, setCategory] = useState(inclusivePlaceCategories[0]);
  const [area, setArea] = useState('');
  const [rating, setRating] = useState('3');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [publicPostUrl, setPublicPostUrl] = useState('');
  const [takedownDraft, setTakedownDraft] = useState('');

  useEffect(() => localStorage.setItem('safeher-community-places', JSON.stringify(places)), [places]);

  function addPlace(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanArea = area.trim();
    if (!cleanArea) return;
    setPlaces((current) => [{
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      category,
      area: cleanArea,
      rating: Number(rating),
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    }, ...current]);
    setArea('');
    setNotes('');
    setMessage('Saved on this device only. This entry is not shared with a community.');
  }

  function openMap(place: CommunityPlace) {
    const query = encodeURIComponent(`${place.category} ${place.area}`);
    window.open(`https://www.google.com/maps/search/?api=1&query=${query}`, '_blank', 'noopener,noreferrer');
  }

  function removePlace(id: string) {
    setPlaces((current) => current.filter((place) => place.id !== id));
  }

  function createTakedownDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = publicPostUrl.trim();
    if (url) {
      try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('Unsupported URL protocol');
      } catch {
        setTakedownDraft('Enter a valid public http or https post URL, or leave the field blank to create a template with a placeholder.');
        return;
      }
    }
    setTakedownDraft([
      'Request for platform review',
      '',
      `Post URL: ${url || '[paste the public post URL in the platform form]'}`,
      'Request: Please review this content under your platform policies regarding privacy, harassment, impersonation, or non-consensual imagery, as applicable.',
      'Context: [Briefly explain why you are reporting this content. Include only information you choose to disclose.]',
      '',
      'This draft was generated locally. It has not been submitted, and SAFE HER cannot remove content or confirm an outcome.',
    ].join('\n'));
  }

  return <>
    <PageHeading
      eyebrow="RESEARCH · ACCESSIBILITY · DIGITAL RIGHTS"
      title="Women’s Safety Research & Futures"
      description="Explore evidence-led research themes and a privacy-first prototype for documenting inclusive transit and community resources."
    />
    <section className="panel research-question">
      <div><span className="eyebrow">RESEARCH QUESTION</span><h2>Can future technology move women’s safety from emergency response to prevention, protection and legal empowerment?</h2></div>
      <label className="field-label">Research direction
        <select value={researchLevel} onChange={(event) => setResearchLevel(event.target.value)}>
          <option value="national">National-level research paper</option>
          <option value="international">International-level research paper</option>
          <option value="patent">Patent-oriented technology research</option>
          <option value="prototype">Hackathon-ready working prototype</option>
        </select>
      </label>
      <p className="research-direction-note">{researchLevel === 'national'
        ? 'Compare Indian laws, helpline access, implementation gaps and state-level public infrastructure.'
        : researchLevel === 'international'
          ? 'Compare rights-based safety frameworks, accessibility standards and privacy safeguards across countries.'
          : researchLevel === 'patent'
            ? 'Focus on a novel, technically specific mechanism; document prior art and do not claim patentability without professional review.'
            : 'Prioritize a demonstrable, consent-based prototype, transparent limitations and user testing with affected communities.'}</p>
    </section>
    <div className="research-area-grid">
      <article className="panel research-area-card"><span className="research-index">01</span><h2>Indian women’s safety laws</h2><p>Starting points for national research; confirm current text, amendments, jurisdiction and case facts with primary legal sources or a qualified adviser.</p><ul><li>Protection of Women from Domestic Violence Act, 2005</li><li>Sexual Harassment of Women at Workplace Act, 2013</li><li>Dowry Prohibition Act, 1961; POCSO Act, 2012 (children)</li><li>Bharatiya Nyaya Sanhita, 2023; Information Technology Act, 2000</li><li>Transgender Persons (Protection of Rights) Act, 2019</li></ul><div className="research-source-note"><b>Public-transit research lead · Calcutta High Court, August 2021</b><span>The user-provided summary describes directions to display women’s helplines inside/outside public buses and at bus stands, make emergency lines accessible to transgender people, install bus CCTV and display legal-aid numbers. Verify the signed order, case number, exact wording and present implementation before citing it as a legal holding.</span></div><a className="research-link" href="https://www.indiacode.nic.in/" target="_blank" rel="noreferrer">India Code · legislation <ExternalLink size={13} /></a><a className="research-link" href="https://www.calcuttahighcourt.gov.in/" target="_blank" rel="noreferrer">Calcutta High Court · primary source search <ExternalLink size={13} /></a><a className="research-link" href="https://nalsa.gov.in/" target="_blank" rel="noreferrer">National Legal Services Authority <ExternalLink size={13} /></a></article>
      <article className="panel research-area-card"><span className="research-index">02</span><h2>Safety technology & its limits</h2><p>Assess SOS, GPS sharing, CCTV, evidence hashes and content-reporting tools by consent, response time, accessibility and real-world availability.</p><ul><li>An SOS screen does not dispatch responders unless an authorized service is integrated.</li><li>A map listing or rating is not a verified safety guarantee.</li><li>CCTV raises governance, retention, access-control and misuse questions.</li><li>Moderation can miss abuse or wrongly flag lawful speech; provide appeal and human review.</li></ul></article>
      <article className="panel research-area-card"><span className="research-index">03</span><h2>AI, IoT & wearables</h2><p>Research voice-triggered assistance, opt-in wearables, connected public infrastructure and on-device processing as design possibilities—not active SAFE HER integrations.</p><ul><li>Require user-controlled activation, clear feedback and a reliable manual fallback.</li><li>Measure false alarms and missed events before any operational use.</li><li>Keep location sharing visible, revocable and off by default.</li><li>Consider smart jewellery and connected roads as prototypes requiring accessibility and safety testing.</li></ul></article>
      <article className="panel research-area-card"><span className="research-index">04</span><h2>Future, privacy & ethics</h2><p>Explore 2030–2050 concepts—smart roads, safety jewellery, legal companions, robotics and coordinated response—alongside the risks they could create.</p><ul><li>Holographic assistants, contact lenses and brain-computer interfaces are speculative research topics, not available safety tools.</li><li>Do not normalize continuous surveillance or predictive policing.</li><li>Include trans people and other affected communities in design and governance.</li><li>Minimize data collection, retention and identity exposure.</li></ul></article>
    </div>
    <section className="panel transit-map-panel">
      <div className="panel-heading"><div><span className="eyebrow">TRANSIT & INCLUSIVE PLACES</span><h2>Community resource map · local prototype</h2></div><MapPinned size={20} /></div>
      <div className="demo-note"><MapPin size={16} /><span><b>Private by default, unverified.</b> Entries stay in this browser; they are not published or shared. SAFE HER does not verify access, gender inclusion, current operation, or route safety. Add only a broad public area—not a home address, person’s name or sensitive incident details.</span></div>
      <form className="form-grid transit-place-form" onSubmit={addPlace}>
        <label className="field-label">Resource type<select value={category} onChange={(event) => setCategory(event.target.value)}>{inclusivePlaceCategories.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label className="field-label">Public area / locality<input required maxLength={120} value={area} onChange={(event) => setArea(event.target.value)} placeholder="City, district or public transit area" /></label>
        <label className="field-label">Your experience rating<select value={rating} onChange={(event) => setRating(event.target.value)}><option value="5">5 · positive experience</option><option value="4">4 · mostly positive</option><option value="3">3 · mixed / unsure</option><option value="2">2 · difficult experience</option><option value="1">1 · poor experience</option></select></label>
        <label className="field-label">Non-identifying access note (optional)<input maxLength={240} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Hours, step-free access, or public transit landmark" /></label>
        <button className="button primary transit-save" type="submit"><Plus size={15} /> Save local entry</button>
      </form>
      {message && <p className="research-confirmation" role="status">{message}</p>}
      {places.length ? <div className="community-place-list">{places.map((place) => <article className="community-place-card" key={place.id}><span className="operations-item-icon"><MapPin size={17} /></span><div><b>{place.category}</b><small>{place.area} · Community-submitted, not verified · Rating {place.rating}/5</small>{place.notes && <p>{place.notes}</p>}</div><button className="button secondary compact" onClick={() => openMap(place)} type="button">Open map</button><button className="icon-button delete" onClick={() => removePlace(place.id)} aria-label={`Delete ${place.category} entry in ${place.area}`} type="button"><Trash2 size={16} /></button></article>)}</div> : <div className="research-empty"><MapPinned size={26} /><b>No local map entries</b><span>Add a broad public locality to try the private prototype. It will not be shared with other users.</span></div>}
    </section>
    <section className="panel digital-safety-panel">
      <div className="panel-heading"><div><span className="eyebrow">DIGITAL SAFETY · ANTI-HARASSMENT</span><h2>Doxxing & non-consensual image response</h2></div><ShieldCheck size={20} /></div>
      <p>Trans women may face outing, deadnaming, doxxing and non-consensual image sharing. A real automated detector or takedown system is not connected here. Use these privacy-first steps instead:</p>
      <div className="digital-safety-steps"><div><b>1 · Preserve safely</b><span>Record public URLs, dates and platform names when safe. Do not download, forward or repost intimate material.</span></div><div><b>2 · Reduce exposure</b><span>Review account privacy and remove location/identity details from new public posts. Do not upload sensitive files to this prototype.</span></div><div><b>3 · Report through the platform</b><span>Use the platform’s official reporting flow and the specialist support links in Image Guard. Removal is not guaranteed.</span></div></div>
      <div className="research-source-note"><b>Future build ideas · not connected</b><span>Research opt-in metadata cleanup, privacy-preserving public-post triage, independently evaluated deepfake classifiers and platform-specific takedown request helpers. Avoid private-account crawling, person identification and automatic reporting without consent and human review.</span></div>
      <div className="action-row"><button className="button secondary" onClick={() => onNavigate('guard')}><ShieldAlert size={15} /> Open Image Guard & response links</button><button className="button secondary" onClick={() => onNavigate('vault')}><LockKeyhole size={15} /> Review local evidence tools</button></div>
      <form className="takedown-draft-form" onSubmit={createTakedownDraft}>
        <label className="field-label">Public post URL (optional; kept in this tab)<input type="url" maxLength={2000} value={publicPostUrl} onChange={(event) => setPublicPostUrl(event.target.value)} placeholder="https://platform.example/post" /></label>
        <button className="button secondary"><FileText size={15} /> Generate local request draft</button>
      </form>
      {takedownDraft && <div className="report-preview"><b>Not submitted · review and edit before using</b><pre>{takedownDraft}</pre><button className="button secondary compact" onClick={() => downloadText('platform-review-request.txt', takedownDraft)}><Download size={14} /> Download draft</button></div>}
      <div className="research-source-note"><b>2025 Jane Kaushik reference</b><span>This name/year was included in the user-provided research prompt, but no case citation or primary-source link was supplied. Verify the judgment and its scope before relying on or quoting it.</span></div>
    </section>
  </>;
}

function Metric({ icon: Icon, value, label, trend, danger = false }: { icon: React.ComponentType<{ size?: number }>; value: string; label: string; trend: string; danger?: boolean }) {
  return <article className={`metric ${danger ? 'danger' : ''}`}><span className="metric-icon"><Icon size={19} /></span><div><b>{value}</b><span>{label}</span></div><small>{trend}</small></article>;
}
function Timeline({ drafts, evidence, onNavigate }: {
  drafts: IncidentDraft[];
  evidence: EvidenceRecord[];
  onNavigate: (id: string) => void;
}) {
  const items = [
    ...drafts.slice(0, 3).map((draft) => ({
      icon: FileText,
      title: `${draft.reference} · ${draft.category}`,
      copy: `${draft.status} · ${new Date(draft.createdAt).toLocaleString()}`,
      tone: 'violet',
      page: 'cases',
    })),
    ...evidence.slice(0, 3).map((item) => ({
      icon: LockKeyhole,
      title: `Evidence preserved · ${item.name}`,
      copy: `SHA-256 integrity record · ${new Date(item.created).toLocaleString()}`,
      tone: 'green',
      page: 'vault',
    })),
  ].slice(0, 5);
  return <div className="timeline">{items.length ? items.map((item) => <button className="timeline-row timeline-button" key={`${item.title}-${item.copy}`} onClick={() => onNavigate(item.page)}><span className={`timeline-icon ${item.tone}`}><item.icon size={16} /></span><div><b>{item.title}</b><p>{item.copy}</p></div><ChevronRight size={15} /></button>) : <div className="timeline-empty"><FileText size={22} /><span>Your incident and evidence activity will appear here. Nothing is reported automatically.</span></div>}</div>;
}
function QuickAction({ icon: Icon, title, copy, onClick }: {
  icon: React.ComponentType<{ size?: number }>;
  title: string;
  copy: string;
  onClick: () => void;
}) {
  return <button className="quick-action" onClick={onClick}><span><Icon size={19} /></span><div><b>{title}</b><small>{copy}</small></div><ChevronRight size={16} /></button>;
}

async function sha256(file: File) {
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function evidenceDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('safe-her-evidence', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('files', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open private evidence storage.'));
  });
}

async function storeEvidenceFile(id: string, file: File): Promise<void> {
  const database = await evidenceDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction('files', 'readwrite');
    transaction.objectStore('files').put({ id, name: file.name, type: file.type, blob: file });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Could not save this evidence file on this device.'));
    transaction.onabort = () => reject(transaction.error || new Error('Evidence file storage was interrupted.'));
  }).finally(() => database.close());
}

async function downloadEvidenceFile(id: string): Promise<void> {
  const database = await evidenceDatabase();
  const saved = await new Promise<{ name: string; blob: Blob } | undefined>((resolve, reject) => {
    const request = database.transaction('files', 'readonly').objectStore('files').get(id);
    request.onsuccess = () => resolve(request.result as { name: string; blob: Blob } | undefined);
    request.onerror = () => reject(request.error || new Error('Could not read the saved evidence file.'));
  }).finally(() => database.close());
  if (!saved) throw new Error('The original file is not available in this browser.');
  const url = URL.createObjectURL(saved.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = saved.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function deleteEvidenceFile(id: string): Promise<void> {
  const database = await evidenceDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction('files', 'readwrite');
    transaction.objectStore('files').delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Could not delete the saved evidence file.'));
  }).finally(() => database.close());
}

function SafePage({ contacts, sosActive, setSosActive, setToast, setEvidence, onNavigate }: {
  contacts: TrustedContact[];
  sosActive: boolean;
  setSosActive: React.Dispatch<React.SetStateAction<boolean>>;
  setToast: (message: string) => void;
  setEvidence: React.Dispatch<React.SetStateAction<EvidenceRecord[]>>;
  onNavigate: (id: string) => void;
}) {
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [location, setLocation] = useState<UserLocation | null>(null);
  const [locStatus, setLocStatus] = useState('Location sharing is off');
  const [routeOrigin, setRouteOrigin] = useState('');
  const [routeDestination, setRouteDestination] = useState('');
  const [routeStatus, setRouteStatus] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const cameraRequestRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (videoRef.current && cameraStream) videoRef.current.srcObject = cameraStream;
  }, [cameraStream]);

  useEffect(() => () => cameraStream?.getTracks().forEach((track) => track.stop()), [cameraStream]);

  function toggleVoice() {
    const speechWindow = window as Window & {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) { setVoiceText('Voice activation is not supported by this browser. Use the SOS button instead.'); return; }
    if (voiceListening) { recognitionRef.current?.stop(); setVoiceListening(false); return; }
    const recognition = new Recognition();
    recognition.lang = 'en-IN';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const text = event.results[0][0].transcript;
      setVoiceText(text);
      if (/sos|safe|help|emergency/i.test(text)) setSosActive(true);
    };
    recognition.onerror = () => setVoiceText('Voice recognition was unavailable. No call or message was sent.');
    recognition.onend = () => setVoiceListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setVoiceListening(true);
  }

  function requestLocation() {
    if (!navigator.geolocation) { setLocStatus('Location sharing is not supported'); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({ lat: position.coords.latitude, lon: position.coords.longitude });
        setLocStatus('Current location is available for you to copy or share');
      },
      () => setLocStatus('Location permission was declined'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function stopLocation() {
    setLocation(null);
    setLocStatus('Location sharing stopped');
  }

  function useCurrentLocationForRoute() {
    if (!navigator.geolocation) { setRouteStatus('Location is not supported. Enter a start point instead.'); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setRouteOrigin(`${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`);
        setRouteStatus('Start point filled locally. It is shared only if you open directions in Google Maps.');
      },
      () => setRouteStatus('Location permission was not granted. Enter a start point instead.'),
      { timeout: 10000, maximumAge: 60000 },
    );
  }

  async function openCamera() {
    setCameraError('');
    setCameraOpen(true);
    setCameraBusy(true);
    const requestId = ++cameraRequestRef.current;
    if (!window.isSecureContext) {
      setCameraError('Camera access requires HTTPS or localhost. Open SAFE HER from its secure address, then retry.');
      setCameraBusy(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser does not provide camera access. Try an up-to-date browser on HTTPS or localhost.');
      setCameraBusy(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      setCameraStream(stream);
    } catch (error) {
      if (requestId !== cameraRequestRef.current) return;
      const errorName = error instanceof Error ? error.name : '';
      if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
        setCameraError('Camera access was denied or blocked. In the browser, open the site controls beside the address bar, set Camera to Allow, then reload this page and retry. Also check Windows Settings > Privacy & security > Camera and enable camera access for desktop apps. If this is an embedded preview, open SAFE HER directly in a browser tab.');
      } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
        setCameraError('No available camera was found. Connect or enable a camera, then retry.');
      } else if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
        setCameraError('The camera is busy or unavailable. Close other apps or browser tabs using it, then retry.');
      } else if (errorName === 'SecurityError') {
        setCameraError('The browser blocked camera access for security. Open this site over HTTPS or localhost and check the site camera permission.');
      } else {
        setCameraError(`Camera could not be opened (${errorName || 'unknown error'}). Check browser and device camera permissions, then retry.`);
      }
    } finally {
      if (requestId === cameraRequestRef.current) setCameraBusy(false);
    }
  }

  function closeCamera() {
    cameraRequestRef.current += 1;
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    setCameraOpen(false);
    setCameraBusy(false);
    setCameraError('');
  }

  async function captureEvidence() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraStream) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) { setCameraError('The camera snapshot is unavailable in this browser.'); return; }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) { setCameraError('The snapshot could not be captured.'); return; }
    const file = new File([blob], `safe-her-${Date.now()}.jpg`, { type: 'image/jpeg' });
    const hash = await sha256(file);
    setEvidence((items) => [{
      id: globalThis.crypto?.randomUUID?.() || String(Date.now()),
      name: file.name,
      type: file.type,
      size: file.size,
      hash,
      created: new Date().toISOString(),
      category: 'SAFE HER camera capture',
    }, ...items]);
    setToast('Snapshot hashed. The photo itself was not saved; only its metadata and SHA-256 hash were kept locally.');
    closeCamera();
  }

  function messageTrustedContact() {
    const contact = contacts.find((item) => item.phone && item.phone !== '112');
    if (!contact) { setToast('Add a trusted contact before sending a message'); onNavigate('contacts'); return; }
    const message = `SAFE HER emergency message. I may need help.${location ? ` My reported location: ${location.lat.toFixed(5)}, ${location.lon.toFixed(5)}.` : ''} Please contact me.`;
    window.location.href = `sms:${encodeURIComponent(contact.phone)}?body=${encodeURIComponent(message)}`;
  }

  const validRouteAddress = (value: string) => value.trim().length >= 5
    && /[A-Za-z0-9]/.test(value)
    && !/^(?:[0-9. ,+-]+|current location)$/i.test(value.trim());
  const routeReady = validRouteAddress(routeOrigin) && validRouteAddress(routeDestination);
  const directionsUrl = routeReady
    ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(routeOrigin.trim())}&destination=${encodeURIComponent(routeDestination.trim())}&travelmode=walking`
    : '';

  return <>
    <PageHeading eyebrow="EMERGENCY CONTROL" title="SAFE HER SOS" description="One-tap safety, voice activation and consent-based evidence capture." />
    <div className="safe-status-strip"><span><i /> ON-DEVICE SAFETY TOOLS</span><b><LocateFixed size={13} /> {location ? 'LOCATION AVAILABLE' : 'LOCATION OFF'}</b></div>
    {sosActive && <div className="sos-alert" role="alert"><Siren size={22} /><div><b>SAFE assistance prepared</b><span>Confirm before calling 112 or messaging a trusted contact.</span></div><button onClick={() => setSosActive(false)} aria-label="Close"><X size={18} /></button></div>}
    <section className="safe-action-grid">
      <button className="emergency-sos" onClick={() => setSosActive(true)}><span><Siren size={34} /></span><b>SOS</b><small>Activate emergency controls</small></button>
      <div className="safe-action-panel">
        <div className="voice-status"><button className={`voice-orb ${voiceListening ? 'listening' : ''}`} onClick={toggleVoice} aria-label="Voice activate SAFE HER"><Mic size={24} /></button><div><b>{voiceListening ? 'Listening…' : 'Voice activation'}</b><span>{voiceText || 'Say “SAFE HER” or “Emergency”'}</span></div></div>
        <div className="action-stack">
          <a className="action-row-button emergency" href="tel:112"><Phone size={18} /><div><b>Call 112</b><span>India emergency services</span></div><ChevronRight size={16} /></a>
          <a className="action-row-button" href="tel:181"><Phone size={18} /><div><b>Call 181</b><span>Women Helpline · availability varies by state</span></div><ChevronRight size={16} /></a>
          <a className="action-row-button" href="tel:1091"><Phone size={18} /><div><b>Call 1091</b><span>Women police helpline · where available</span></div><ChevronRight size={16} /></a>
          <button className="action-row-button" onClick={messageTrustedContact}><MessageSquareWarning size={18} /><div><b>Message trusted contact</b><span>Opens your device SMS composer</span></div><ChevronRight size={16} /></button>
          <a className="action-row-button" href="https://cybercrime.gov.in/" target="_blank" rel="noreferrer"><span className="portal-emblem"><img src={CYBER_PORTAL_LOGO_URL} alt="National Cyber Crime Reporting Portal emblem" /></span><div><b>National Cyber Crime Reporting Portal</b><span>Official India reporting site · Emergency: 112</span></div><ChevronRight size={16} /></a>
          <button className="action-row-button" onClick={openCamera}><Camera size={18} /><div><b>Capture suspicious person</b><span>Camera only starts after consent</span></div><ChevronRight size={16} /></button>
        </div>
      </div>
    </section>
    {cameraOpen && <section className="panel camera-panel"><div className="panel-heading"><div><span className="eyebrow">SUSPICIOUS PERSON CAMERA</span><h2>Secure snapshot</h2></div><button className="icon-button" onClick={closeCamera} aria-label="Close camera"><X size={17} /></button></div>{cameraError ? <><div className="demo-note camera-error-note"><CircleHelp size={16} /><span><b>Camera access issue</b>{cameraError}</span></div><div className="action-row"><button className="button primary" onClick={openCamera}><Camera size={16} /> Try camera again</button><button className="button secondary" onClick={closeCamera}>Close camera</button></div></> : cameraBusy ? <><div className="demo-note"><CircleHelp size={16} /><span><b>Waiting for camera permission</b>Allow camera access in your browser prompt. If no prompt appears, check the site and Windows camera permissions, then retry.</span></div><button className="button secondary" onClick={closeCamera}>Cancel</button></> : cameraStream && <><video ref={videoRef} autoPlay playsInline muted /><canvas ref={canvasRef} hidden /><div className="camera-storage-note">Only file metadata and a SHA-256 hash are saved locally. The snapshot image itself is discarded after hashing.</div><div className="action-row"><button className="button primary" onClick={captureEvidence}><Camera size={16} /> Capture & hash only</button><button className="button secondary" onClick={closeCamera}>Close camera</button></div></>}</section>}
    <div className="dashboard-grid">
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">LOCATION</span><h2>Consent-based sharing</h2></div></div><div className="location-status"><LocateFixed size={21} /><div><b>{locStatus}</b>{location && <span>{location.lat.toFixed(5)}, {location.lon.toFixed(5)}</span>}</div></div><div className="action-row"><button className="button primary" onClick={requestLocation}><LocateFixed size={16} /> Share with me</button>{location && <button className="button danger-outline" onClick={stopLocation}><X size={16} /> Stop sharing</button>}</div></section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">TRUSTED NETWORK</span><h2>Emergency contacts</h2></div></div>{contacts.slice(0, 3).map((contact) => <a className="contact-row" href={`tel:${encodeURIComponent(contact.phone)}`} key={contact.id}><span><UserIcon /></span><div><b>{contact.name}</b><small>{contact.relation}</small></div><Phone size={16} /></a>)}</section>
    </div>
    <section className="panel route-planner">
      <div className="panel-heading"><div><span className="eyebrow">USER-CONTROLLED NAVIGATION</span><h2>Plan a route</h2><p>Enter a start and destination, then open directions with your chosen map provider.</p></div></div>
      <div className="route-controls">
        <label className="field-label">Start point — written address<input value={routeOrigin} onChange={(event) => { setRouteOrigin(event.target.value); setRouteStatus(''); }} placeholder="Example: 12 MG Road, Bengaluru" /></label>
        <button className="button secondary route-location-button" onClick={useCurrentLocationForRoute}><LocateFixed size={15} /> Use current location</button>
        <label className="field-label">Destination — written address<input value={routeDestination} onChange={(event) => { setRouteDestination(event.target.value); setRouteStatus(''); }} placeholder="Example: Connaught Place, New Delhi" /></label>
        {directionsUrl ? <a className="button primary route-open-button" href={directionsUrl} target="_blank" rel="noreferrer" onClick={() => setRouteStatus('Only this address pair will be sent to Google Maps after you continue.')}><MapPin size={15} /> Open written-address directions</a> : <button className="button primary route-open-button" disabled><MapPin size={15} /> Enter two written addresses</button>}
      </div>
      {routeStatus && <p className="route-status" role="status">{routeStatus}</p>}
      <div className="demo-note"><CircleHelp size={16} /><span><b>Written addresses only.</b> Do not use coordinates or private location details unless they are necessary. Directions are not a safety rating; SAFE HER has no live danger feed and cannot guarantee a safe zone or route. Google Maps receives this address pair only after you open directions.</span></div>
    </section>
  </>;
}

function UserIcon() { return <Users size={16} />; }

function ImageGuard({ setEvidence, setToast, onNavigate, onPrepareReport }: {
  setEvidence: React.Dispatch<React.SetStateAction<EvidenceRecord[]>>;
  setToast: (message: string) => void;
  onNavigate: (id: string) => void;
  onPrepareReport: (narrative: string) => void;
}) {
  const { t, language } = useI18n();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [url, setUrl] = useState('');
  const [risk, setRisk] = useState<RiskAssessment | null>(null);
  const [busy, setBusy] = useState(false);
  const [sensitiveFile, setSensitiveFile] = useState(false);
  const [minorContentExclusion, setMinorContentExclusion] = useState(false);
  const [serverConsent, setServerConsent] = useState(false);
  const [serverStatus, setServerStatus] = useState<'checking' | 'available' | 'unavailable'>('checking');
  const [serverRetry, setServerRetry] = useState(0);
  const [maxFileBytes, setMaxFileBytes] = useState(MAX_FILE_BYTES);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    fetch(`${API_BASE_URL}/api/v1/image/status`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Image check service responded with ${response.status}`);
        const status = await response.json() as ImageInspectionStatus;
        if (status.status !== 'available' || status.max_file_bytes < 1 || !status.supported_formats.includes('image/png')) {
          throw new Error('Image check service is not available');
        }
        setMaxFileBytes(status.max_file_bytes);
        setServerStatus('available');
      })
      .catch(() => setServerStatus('unavailable'))
      .finally(() => window.clearTimeout(timeout));
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [serverRetry]);

  function choose(fileObject?: File) {
    if (!fileObject) return;
    if (!minorContentExclusion) {
      setToast(t('guard.error.safety'));
      return;
    }
    if (!/\.(png|jpe?g|webp|mp4)$/i.test(fileObject.name)) {
      setToast(t('guard.error.type'));
      return;
    }
    if (fileObject.size > maxFileBytes) {
      setToast(t('guard.error.size').replace('{size}', String(maxFileBytes / (1024 * 1024))));
      return;
    }
    setFile(fileObject);
    setServerConsent(false);
    setRisk(null);
    setPreview(URL.createObjectURL(fileObject));
  }

  async function analyze() {
    if (!file && !url.trim()) { setToast(t('guard.error.input')); return; }
    if (!file) {
      let host = '';
      try {
        const parsed = new URL(url.trim());
        if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid');
        host = parsed.hostname;
      } catch {
        setToast('Enter a complete public http:// or https:// URL.');
        return;
      }
      setRisk({
        status: 'unavailable',
        indicators: [
          `Public URL checked locally: ${host}`,
          'No web crawl, account lookup, or profile-analysis service was connected.',
          'The URL was not sent to an AI or identity service.',
        ],
        actions: [
          'Use the platform’s official report/removal flow.',
          'Do not treat this check as a finding about a person or account.',
          t('guard.result.officialLinks'),
        ],
      });
      return;
    }
    if (sensitiveFile) {
      setToast(t('guard.error.private'));
      return;
    }
    if (!serverConsent) {
      setToast(t('guard.error.consent'));
      return;
    }
    if (serverStatus !== 'available') {
      setToast(t('guard.server.unavailable'));
      return;
    }
    setBusy(true);
    setRisk(null);
    try {
      const body = new FormData();
      const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
      body.append('file', file, `upload${extension}`);
      body.append('consent_to_process', 'true');
      const response = await fetch(`${API_BASE_URL}/api/v1/image/inspect`, { method: 'POST', body });
      if (!response.ok) {
        const errorBody = await response.json().catch(() => null);
        const detail = typeof errorBody?.detail === 'string' ? errorBody.detail : `${response.status}`;
        throw new Error(`${t('guard.error.service')} ${detail}.`);
      }
      const result = await response.json() as FileInspectionResponse;
      setRisk({
        status: 'technical-check',
        indicators: [
          `${t('guard.result.format')} ${result.detected_format}.`,
          `${t('guard.result.size')} ${result.size_bytes.toLocaleString(language)} bytes.`,
          ...(result.dimensions ? [`${t('guard.result.dimensions')} ${result.dimensions.width} × ${result.dimensions.height}.`] : []),
          ...result.warnings.map((warning) => {
            if (warning === 'The browser-declared media type does not match the file signature.') return t('guard.warning.mime');
            if (warning === 'The filename extension does not match the detected file signature.') return t('guard.warning.extension');
            return warning;
          }),
          result.stored ? t('guard.result.stored') : t('guard.result.notStored'),
        ],
        actions: [
          t('guard.result.interpretation'),
          t('guard.result.noModel'),
          t('guard.result.notProof'),
        ],
      });
    } catch (error) {
      if (error instanceof TypeError) setToast(t('guard.error.unavailable'));
      else if (error instanceof SyntaxError) setToast(t('guard.error.response'));
      else if (error instanceof Error) setToast(error.message);
      else setToast(t('guard.error.unknown'));
    } finally {
      setBusy(false);
    }
  }

  async function preserve() {
    if (!file) { setToast(t('guard.error.noFile')); return; }
    if (sensitiveFile) { setToast(t('guard.error.privateStorage')); return; }
    setBusy(true);
    const hash = await sha256(file);
    setEvidence((items) => [{
      id: globalThis.crypto?.randomUUID?.() || String(Date.now()),
      name: file.name,
      type: file.type,
      size: file.size,
      hash,
      created: new Date().toISOString(),
      category: 'File-property review',
    }, ...items]);
    setBusy(false);
    setToast(t('guard.success.saved'));
  }

  function prepareIntimateImageReport() {
    const urlNote = url.trim() ? `Public post/profile URL supplied by reporter: ${url.trim()}` : 'No public post URL supplied yet.';
    const selectedFile = file && !sensitiveFile ? `A non-intimate evidence file is selected locally: ${file.name}.` : 'No media file has been attached to this statement.';
    onPrepareReport([
      'I am reporting possible non-consensual sharing of an intimate image/video and request guidance on reporting and removal. This is my report for authority review; the relationship and identity of any account are not independently verified.',
      urlNote,
      selectedFile,
      'Please review the original post and determine the appropriate action. I have not sent media through SAFE HER.',
    ].join('\n\n'));
    onNavigate('report');
  }

  return <>
    <PageHeading eyebrow={t('guard.eyebrow')} title={t('guard.title')} description={t('guard.description')} action={<button className="button secondary" onClick={() => onNavigate('report')}><Globe2 size={16} /> {t('guard.incident')}</button>} />
    <div className="report-safety sensitive-banner"><ShieldCheck size={19} /><span><b>{t('guard.banner.title')}</b><small>{t('guard.banner.body')}</small></span></div>
    <div className="guard-grid">
      <section className="panel upload-panel">
        <label className="toggle-row upload-safety-check"><input type="checkbox" checked={minorContentExclusion} onChange={(e) => { const checked = e.target.checked; setMinorContentExclusion(checked); if (!checked) { setFile(null); setPreview(''); setServerConsent(false); setRisk(null); } }} /><span><b>{t('guard.uploadSafety.title')}</b><small>{t('guard.uploadSafety.body')}</small></span></label>
        <label className="toggle-row sensitive-toggle"><input type="checkbox" checked={sensitiveFile} onChange={(e) => { setSensitiveFile(e.target.checked); if (e.target.checked) { setServerConsent(false); setRisk(null); } }} /><span><b>{t('guard.sensitive.title')}</b><small>{t('guard.sensitive.body')}</small></span></label>
        <label className="toggle-row upload-server-consent"><input type="checkbox" checked={serverConsent} disabled={!file || sensitiveFile || serverStatus !== 'available'} onChange={(e) => setServerConsent(e.target.checked)} /><span><b>{t('guard.serverConsent.title')}</b><small>{t('guard.serverConsent.body')} {t(serverStatus === 'checking' ? 'guard.server.checking' : serverStatus === 'available' ? 'guard.server.connected' : 'guard.server.unavailable')}</small></span></label>
        {serverStatus === 'unavailable' && <button className="button secondary" type="button" onClick={() => { setServerStatus('checking'); setServerRetry((attempt) => attempt + 1); }}>{t('guard.server.retry')}</button>}
        <div className={`drop-zone ${preview ? 'has-preview' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => choose(e.dataTransfer.files[0])}>
          {preview && !sensitiveFile ? (file?.type.startsWith('video/') ? <video src={preview} controls aria-label={t('guard.file.videoPreview')} /> : <img src={preview} alt={t('guard.file.imagePreview')} />) : <><span><Camera size={28} /></span><b>{sensitiveFile && file ? t('guard.file.private') : t('guard.file.prompt')}</b><small>{t('guard.file.limit').replace('{size}', String(maxFileBytes / (1024 * 1024)))}</small></>}
          <button className="button primary" disabled={!minorContentExclusion} onClick={() => inputRef.current?.click()}><Plus size={16} /> {t('guard.file.select')}</button>
          <input ref={inputRef} type="file" accept=".png,.jpg,.jpeg,.webp,.mp4,image/png,image/jpeg,image/webp,video/mp4" hidden disabled={!minorContentExclusion} onChange={(e) => choose(e.target.files?.[0])} />
        </div>
        <label className="field-label">{t('guard.url.label')}<input value={url} onChange={(e) => { setUrl(e.target.value); setRisk(null); }} placeholder={t('guard.url.placeholder')} /></label>
        <div className="action-row"><button className="button primary" onClick={analyze} disabled={busy || Boolean(file && (sensitiveFile || !serverConsent || serverStatus !== 'available'))}><Radar size={16} /> {busy ? t('guard.check.busy') : file ? t('guard.check.file') : t('guard.check.profile')}</button>{file && !sensitiveFile && <button className="button secondary" onClick={preserve} disabled={busy}><LockKeyhole size={16} /> {t('guard.evidence.hash')}</button>}</div>
        <div className="demo-note"><CircleHelp size={16} /><span><b>{t('guard.ai.title')}</b> {t('guard.ai.body')}</span></div>
      </section>
      <section className="panel result-panel">
        <div className="panel-heading"><div><span className="eyebrow">{t('guard.result.eyebrow')}</span><h2>{t('guard.result.title')}</h2></div></div>
        {risk ? <>
          <div className="analysis-unavailable"><CircleHelp size={26} /><b>{risk.status === 'technical-check' ? t('guard.result.complete') : t('guard.result.unavailable')}</b><span>{risk.status === 'technical-check' ? t('guard.result.completeBody') : t('guard.result.unavailableBody')}</span></div>
          <h3>{t('guard.result.observed')}</h3>
          <ul>{risk.indicators.map((item) => <li key={item}>{item}</li>)}</ul>
          <h3>{t('guard.result.next')}</h3>
          <ul>{risk.actions.map((item) => <li key={item}>{item}</li>)}</ul>
          <button className="button full" onClick={prepareIntimateImageReport}><FileText size={16} /> {t('guard.result.report')}</button>
        </> : <div className="empty-result"><Radar size={38} /><b>{t('guard.result.emptyTitle')}</b><span>{t('guard.result.emptyBody')}</span></div>}
      </section>
    </div>
    <section className="panel media-review-panel">
      <div className="panel-heading"><div><span className="eyebrow">{t('guard.capabilities.eyebrow')}</span><h2>{t('guard.capabilities.title')}</h2></div></div>
      <div className="media-review-grid">
        <article><b>{t('guard.capabilities.server.title')}</b><span>{t('guard.capabilities.server.body')}</span></article>
        <article><b>{t('guard.capabilities.malware.title')}</b><span>{t('guard.capabilities.malware.body')}</span></article>
        <article><b>{t('guard.capabilities.hash.title')}</b><span>{t('guard.capabilities.hash.body')}</span></article>
        <article><b>{t('guard.capabilities.auth.title')}</b><span>{t('guard.capabilities.auth.body')}</span></article>
        <article><b>{t('guard.capabilities.identity.title')}</b><span>{t('guard.capabilities.identity.body')}</span></article>
      </div>
    </section>
    <IntimateImageResponse onPrepareReport={prepareIntimateImageReport} />
  </>;
}

function IntimateImageResponse({ onPrepareReport }: { onPrepareReport: () => void }) {
  const { t } = useI18n();
  const [area, setArea] = useState('');
  const [mapType, setMapType] = useState('womenPolice');
  const [mapQuery, setMapQuery] = useState('');
  const [locationError, setLocationError] = useState('');
  const mapOptions = [
    { value: 'womenPolice', label: t('response.map.womenPolice') },
    { value: 'police', label: t('response.map.police') },
    { value: 'oneStop', label: t('response.map.oneStop') },
  ];

  function showMap() {
    if (!area.trim()) return;
    const typeLabel = mapOptions.find((option) => option.value === mapType)?.label || mapOptions[0].label;
    setMapQuery(`${typeLabel} near ${area.trim()}`);
    setLocationError('');
  }

  function useMyLocation() {
    if (!navigator.geolocation) { setLocationError(t('response.map.locationUnsupported')); return; }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setArea(`${position.coords.latitude.toFixed(5)}, ${position.coords.longitude.toFixed(5)}`);
        setLocationError('');
      },
      () => setLocationError(t('response.map.locationDenied')),
      { timeout: 10000, maximumAge: 60000 },
    );
  }

  const mapEmbed = mapQuery
    ? `https://maps.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed`
    : '';
  const mapOpen = mapQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`
    : '';

  return <section className="panel response-hub">
    <div className="panel-heading"><div><span className="eyebrow">{t('response.eyebrow')}</span><h2>{t('response.title')}</h2><p>{t('response.description')}</p></div></div>
    <div className="response-grid">
      <a className="response-card emergency-card" href="tel:112"><span><Phone size={19} /></span><div><b>{t('response.call.title')}</b><small>{t('response.call.body')}</small></div><ExternalLink size={15} /></a>
      <a className="response-card" href="https://cybercrime.gov.in/" target="_blank" rel="noreferrer"><span className="portal-emblem"><img src={CYBER_PORTAL_LOGO_URL} alt="National Cyber Crime Reporting Portal emblem" /></span><div><b>{t('response.cyber.title')}</b><small>{t('response.cyber.body')} · Emergency: 112</small></div><ExternalLink size={15} /></a>
      <a className="response-card" href="https://ncwapps.nic.in/" target="_blank" rel="noreferrer"><span><HeartHandshake size={19} /></span><div><b>{t('response.ncw.title')}</b><small>{t('response.ncw.body')}</small></div><ExternalLink size={15} /></a>
      <a className="response-card" href="https://support.google.com/websearch/answer/16305143" target="_blank" rel="noreferrer"><span><SearchIcon /></span><div><b>{t('response.google.title')}</b><small>{t('response.google.body')}</small></div><ExternalLink size={15} /></a>
      <a className="response-card" href="https://help.instagram.com/1448439029718288" target="_blank" rel="noreferrer"><span><Image size={19} /></span><div><b>{t('response.instagram.title')}</b><small>{t('response.instagram.body')}</small></div><ExternalLink size={15} /></a>
      <a className="response-card" href="https://stopncii.org/" target="_blank" rel="noreferrer"><span><Fingerprint size={19} /></span><div><b>{t('response.stopncii.title')}</b><small>{t('response.stopncii.body')}</small></div><ExternalLink size={15} /></a>
      <a className="response-card" href="https://takeitdown.ncmec.org/" target="_blank" rel="noreferrer"><span><ShieldCheck size={19} /></span><div><b>{t('response.takedown.title')}</b><small>{t('response.takedown.body')}</small></div><ExternalLink size={15} /></a>
      <a className="response-card" href="https://www.ic3.gov/" target="_blank" rel="noreferrer"><span><Globe2 size={19} /></span><div><b>{t('response.ic3.title')}</b><small>{t('response.ic3.body')}</small></div><ExternalLink size={15} /></a>
    </div>
    <div className="map-search">
      <div className="map-copy"><span className="eyebrow">{t('response.map.eyebrow')}</span><h3>{t('response.map.title')}</h3><p>{t('response.map.body')}</p></div>
      <div className="map-controls">
        <label className="field-label">{t('response.map.type')}<select value={mapType} onChange={(e) => setMapType(e.target.value)}>{mapOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label className="field-label">{t('response.map.area')}<input value={area} onChange={(e) => setArea(e.target.value)} placeholder={t('response.map.placeholder')} /></label>
        <div className="action-row"><button className="button primary" onClick={showMap} disabled={!area.trim()}><MapPin size={15} /> {t('response.map.show')}</button><button className="button secondary" onClick={useMyLocation}><LocateFixed size={15} /> {t('response.map.location')}</button></div>
        {locationError && <p className="form-error">{locationError}</p>}
      </div>
    </div>
    {mapQuery && <div className="map-results"><iframe title={t('response.map.iframeTitle')} src={mapEmbed} loading="lazy" referrerPolicy="no-referrer" /><a className="button secondary" href={mapOpen} target="_blank" rel="noreferrer"><ExternalLink size={15} /> {t('response.map.open')}</a><small>{t('response.map.note')}</small></div>}
    <div className="response-footer"><p>{t('response.footer.body')} {t('response.footer.draftLanguage')}</p><button className="button secondary" onClick={onPrepareReport}><FileText size={15} /> {t('response.footer.button')}</button></div>
  </section>;
}

function SearchIcon() { return <Search size={19} />; }

function Vault({ evidence, setEvidence, setToast }: {
  evidence: EvidenceRecord[];
  setEvidence: React.Dispatch<React.SetStateAction<EvidenceRecord[]>>;
  setToast: (message: string) => void;
}) {
  async function remove(item: EvidenceRecord) {
    if (!window.confirm(`Delete ${item.name} and its local evidence record from this browser? This does not affect a separate original file.`)) return;
    try {
      if (item.category === 'Incident evidence') await deleteEvidenceFile(item.id);
      setEvidence((items) => items.filter((record) => record.id !== item.id));
      setToast('Evidence record deleted');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not delete the evidence file.');
    }
  }
  function exportReport() {
    const report = evidence.map((item, index) =>
      `${index + 1}. ${item.name}\nSHA-256: ${item.hash}\nType: ${item.type || 'Unknown'}\nCaptured/received: ${item.created}\nCategory: ${item.category}`
    ).join('\n\n');
    const blob = new Blob([`SAFE HER Evidence Report\nGenerated: ${new Date().toISOString()}\n\n${report || 'No evidence records.'}`], { type: 'text/plain' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'safe-her-evidence-report.txt';
    link.click();
    URL.revokeObjectURL(link.href);
  }
  return <>
    <PageHeading eyebrow="SECURE EVIDENCE" title="Evidence Vault" description="Original files are never modified or uploaded to a server by this prototype." action={<button className="button primary" onClick={exportReport}><Download size={16} /> Export incident summary</button>} />
    <section className="vault-summary"><div><LockKeyhole size={22} /><span><b>{evidence.length}</b><small>Evidence records</small></span></div><div><Fingerprint size={22} /><span><b>SHA-256</b><small>Integrity verification</small></span></div><div><Activity size={22} /><span><b>Local only</b><small>Prototype storage</small></span></div></section>
    <section className="panel"><div className="panel-heading"><div><span className="eyebrow">INTEGRITY INDEX</span><h2>Secured files</h2></div></div>
      {evidence.length ? <div className="evidence-list">{evidence.map((item) => <article className="evidence-row" key={item.id}><span className="file-icon"><Image size={18} /></span><div className="evidence-main"><b>{item.name}</b><small>{item.type || 'Unknown type'} · {Math.ceil(item.size / 1024)} KB · {new Date(item.created).toLocaleString()}</small><code>{item.hash}</code></div>{item.category === 'Incident evidence' && <button className="icon-button" onClick={() => { void downloadEvidenceFile(item.id).catch((error: unknown) => setToast(error instanceof Error ? error.message : 'Could not download the evidence file.')); }} aria-label={`Download original ${item.name}`} title="Download original"><Download size={16} /></button>}<button className="icon-button delete" onClick={() => { void remove(item); }} aria-label={`Delete ${item.name}`}><Trash2 size={17} /></button></article>)}</div> : <div className="empty-result"><LockKeyhole size={36} /><b>No evidence records yet</b><span>Use Image Guard or Incident & FIR preparation to add evidence.</span></div>}
    </section>
  </>;
}

function ThreatGraph({ incidentDrafts, evidence, onNavigate }: { incidentDrafts: IncidentDraft[]; evidence: EvidenceRecord[]; onNavigate: (id: string) => void }) {
  const activeIncident = incidentDrafts[0];
  const hasLocation = Boolean(activeIncident?.location);
  const linkedEvidence = activeIncident
    ? evidence.filter((item) => activeIncident.evidenceIds.includes(item.id)).slice(0, hasLocation ? 2 : 3)
    : [];
  return <>
    <PageHeading eyebrow="UNIFIED INCIDENT INTELLIGENCE" title="SAFE HER Threat Graph" description="Only your locally saved incident and evidence records appear here. Every relationship is unverified until independently confirmed." />
    <section className="graph-layout">
      <div className="panel graph-panel">
        <div className={`graph-canvas ${activeIncident ? 'has-graph' : ''}`} aria-label="User-submitted incident and evidence graph">
          {activeIncident ? <>
            <span className="node center"><ShieldAlert size={22} /><b>{activeIncident.reference}</b></span>
            <span className="node n1"><MessageSquareWarning size={17} /><b>{activeIncident.category}</b></span>
            {linkedEvidence.map((item, index) => <span className={`node n${index + 2}`} key={item.id}><Image size={17} /><b>{item.name}</b></span>)}
            {hasLocation && <span className={`node n${linkedEvidence.length + 2}`}><MapPin size={17} /><b>{activeIncident.location}</b></span>}
            {[...Array(linkedEvidence.length + Number(hasLocation))].map((_, index) => <i className={`edge e${index + 1}`} key={`${activeIncident.id}-edge-${index}`} />)}
            <div className="graph-label">USER-SUBMITTED · UNVERIFIED LINKS</div>
          </> : <div className="graph-empty"><Radar size={34} /><b>No case data to correlate</b><span>Prepare a report and opt in to save it on this device. The graph shows only saved, user-selected records; it does not detect or verify events.</span></div>}
        </div>
      </div>
      <section className="panel graph-details"><span className="eyebrow">CONNECTION EXPLANATION</span><h2>{activeIncident?.reference || 'No active incident'}</h2><div className="detail-row"><span>Case category</span><b>{activeIncident?.category || '—'}</b></div><div className="detail-row"><span>Linked evidence</span><b>{linkedEvidence.length}</b></div><div className="detail-row"><span>Verified links</span><b>0</b></div><div className="relationship-note"><AlertTriangle size={17} /><p>{activeIncident ? 'Items are linked only because you selected them for the same draft. This does not prove a person’s identity, wrongdoing, or connection to another event.' : 'No cases are currently stored on this device. Nothing is fabricated or inferred.'}</p></div><div className="action-row"><button className="button secondary" onClick={() => onNavigate('report')}>Prepare incident draft</button></div></section>
    </section>
  </>;
}

function makeIncidentStatement(draft: IncidentDraft, evidence: EvidenceRecord[]) {
  const attached = evidence.filter((item) => draft.evidenceIds.includes(item.id));
  return [
    'SAFE HER — INCIDENT STATEMENT PREPARATION AID',
    'DRAFT ONLY — NOT AN FIR, POLICE REPORT, LEGAL OPINION OR SUBMISSION',
    '',
    `Reference: ${draft.reference}`,
    `Prepared: ${new Date(draft.createdAt).toLocaleString()}`,
    `Reporting mode selected: ${draft.reportingMode || 'confidential'} (this label does not guarantee confidentiality)`,
    `Jurisdiction: ${draft.jurisdiction}`,
    `Incident type selected by reporter: ${draft.category}`,
    `Date and time reported: ${draft.occurredAt || 'Not provided'}`,
    `Location reported: ${draft.location || 'Not provided'}`,
    `Reporter name: ${draft.reportingMode === 'anonymous' ? 'Not included in this draft' : draft.reporterName || 'Not provided'}`,
    '',
    'FACTUAL NARRATIVE (reporter-provided):',
    draft.narrative,
    '',
    'USER-SELECTED EVIDENCE REFERENCES:',
    ...(attached.length ? attached.map((item) => `- ${item.name} | SHA-256: ${item.hash}`) : ['- None attached']),
    '',
    'Please review every detail for accuracy before sharing. This draft does not allege guilt or determine an offence. The receiving authority decides whether an FIR or other report is appropriate. SAFE HER has not transmitted this document or evidence.',
  ].join('\n');
}

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

const medicalCareConcernCategory = 'Suspected non-consensual sexual contact during medical care';

const protectionCategories = [
  'Domestic violence / coercive control',
  'Dowry harassment or violence',
  'Forced pregnancy termination or pregnancy-related coercion',
  'Violence against a girl child, including gender-based violence',
  'Child abuse or neglect',
  'Child marriage',
  'Trafficking or exploitation',
  medicalCareConcernCategory,
  'Other / unsure',
];

function ProtectionCenter({ onNavigate, onSelectCategory }: {
  onNavigate: (id: string) => void;
  onSelectCategory: (category: string) => void;
}) {
  const [under18, setUnder18] = useState(false);

  function chooseCategory(category: string) {
    onSelectCategory(category);
    onNavigate('report');
  }

  return <>
    <PageHeading eyebrow="WOMEN & CHILD PROTECTION" title="Protection reporting center" description="Choose a clearly named category to prepare a factual report draft. No account is required to start an anonymous draft; SAFE HER does not submit it to authorities." />
    <div className="report-safety sensitive-banner"><ShieldCheck size={19} /><span><b>Use a device and contact method that feel safe</b><small>These drafts are not encrypted and are not sent automatically. Do not add a location, contact, or detail that could increase risk if someone else can access this device.</small></span></div>
    <section className="panel protection-age-panel">
      <label className="toggle-row"><input type="checkbox" checked={under18} onChange={(event) => setUnder18(event.target.checked)} /><span><b>I am under 18 or unsure</b><small>You can continue without providing your name or an ID. If someone is in immediate danger in India, use the device to call 112 when safe.</small></span></label>
      {under18 && <div className="report-safety"><HeartHandshake size={18} /><span><b>Child-safe reminder</b><small>Share only what is needed to seek help. Contact a trusted adult only if doing so is safe. This demo cannot alert a child-protection worker.</small></span></div>}
    </section>
    <div className="protection-category-grid">
      {protectionCategories.map((category) => <article className="panel protection-category-card" key={category}><span className="protection-category-icon"><HeartHandshake size={19} /></span><h2>{category}</h2><p>{category === medicalCareConcernCategory ? 'For a concern about possible non-consensual contact during an examination or procedure. Record only what you personally know; sedation or lack of awareness does not establish that misconduct occurred. SAFE HER cannot detect, verify, or investigate medical events.' : 'Selecting a category only pre-fills the local report form. It does not determine that an offence occurred.'}</p><button className="button secondary" onClick={() => chooseCategory(category)}>Prepare a report draft <ChevronRight size={15} /></button></article>)}
    </div>
    <div className="report-safety notice-amber"><AlertTriangle size={18} /><span><b>Immediate danger?</b><small>SAFE HER is not an emergency service. In India, call 112 directly when safe. A blank-page quick exit does not erase browser history, downloads, screenshots, saved drafts, or network records.</small></span><a className="button danger-outline" href="tel:112"><Phone size={15} /> Call 112</a></div>
  </>;
}

function SafetyDiary({ entries, setEntries, onNavigate }: {
  entries: DiaryEntry[];
  setEntries: React.Dispatch<React.SetStateAction<DiaryEntry[]>>;
  onNavigate: (id: string) => void;
}) {
  const { language, t } = useI18n();
  const [mood, setMood] = useState('Happy');
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const diaryInputRef = useRef<HTMLTextAreaElement | null>(null);
  const todayKey = new Date().toISOString().slice(0, 10);
  const todayEntryCount = entries.filter((entry) => entry.createdAt.slice(0, 10) === todayKey).length;

  useEffect(() => {
    if (todayEntryCount === 0) diaryInputRef.current?.focus();
  }, [todayEntryCount]);

  function assessConcern(value: string): DiaryEntry['concern'] {
    const normalized = value.toLowerCase();
    const seriousTerms = ['immediate danger', 'hurt me', 'kill me', 'threat', 'stalking', 'following me', 'weapon'];
    const possibleTerms = ['harass', 'harassment', 'torment', 'mental torture', 'abuse', 'intimidat', 'threatened', 'stalk', 'blackmail', 'control', 'fear'];
    if (seriousTerms.some((term) => normalized.includes(term))) return 'serious-concern';
    if (possibleTerms.some((term) => normalized.includes(term))) return 'possible-harassment';
    return 'normal';
  }

  function saveEntry(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    const now = new Date().toISOString();
    if (editingId) {
      setEntries((items) => items.map((item) => item.id === editingId
        ? { ...item, mood, text: text.trim(), updatedAt: now, concern: assessConcern(text) }
        : item));
      setEditingId(null);
    } else {
      setEntries((items) => [{
        id: globalThis.crypto?.randomUUID?.() || String(Date.now()),
        mood,
        text: text.trim(),
        createdAt: now,
        updatedAt: now,
        concern: assessConcern(text),
      }, ...items]);
    }
    setText('');
  }

  function startVoice() {
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceStatus(t('diary.voice.unsupported'));
      return;
    }
    if (recognitionRef.current) return;
    if (!window.isSecureContext) {
      setVoiceStatus(t('diary.voice.secureContext'));
      return;
    }
    let receivedResult = false;
    let recognitionError = false;
    try {
      const recognition = new Recognition();
      recognition.lang = SPEECH_LOCALES[language] || 'en-IN';
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onstart = () => {
        setVoiceStatus(t('diary.voice.listeningHint'));
        setListening(true);
      };
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          receivedResult = true;
          setText((value) => `${value}${value ? ' ' : ''}${transcript}`);
          setVoiceStatus(t('diary.voice.captured'));
        }
      };
      recognition.onerror = (event) => {
        recognitionError = true;
        const statusKey: Record<string, string> = {
          'not-allowed': 'diary.voice.permission',
          'service-not-allowed': 'diary.voice.permission',
          'audio-capture': 'diary.voice.noMicrophone',
          network: 'diary.voice.network',
          'no-speech': 'diary.voice.noSpeech',
          'language-not-supported': 'diary.voice.languageUnsupported',
          'service-not-available': 'diary.voice.serviceUnavailable',
          aborted: 'diary.voice.aborted',
        };
        setVoiceStatus(t(statusKey[event.error] || 'diary.voice.failed'));
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setListening(false);
        if (!receivedResult && !recognitionError) setVoiceStatus(t('diary.voice.noSpeech'));
      };
      recognitionRef.current = recognition;
      setVoiceStatus(t('diary.voice.starting'));
      setListening(true);
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setVoiceStatus(t('diary.voice.failed'));
    }
  }

  function editEntry(entry: DiaryEntry) {
    setEditingId(entry.id);
    setMood(entry.mood);
    setText(entry.text);
  }

  function removeEntry(id: string) {
    if (!window.confirm(t('diary.deleteConfirm'))) return;
    setEntries((items) => items.filter((item) => item.id !== id));
  }

  const seriousCount = entries.filter((item) => item.concern === 'serious-concern').length;
  const possibleCount = entries.filter((item) => item.concern === 'possible-harassment').length;

  return <>
    <PageHeading eyebrow={t('diary.eyebrow')} title={t('diary.title')} description={t('diary.description')} />
    <div className="diary-layout">
      <section className="panel diary-compose">
        <div className="panel-heading"><div><span className="eyebrow">{t('diary.privateSpace')}</span><h2>{t('diary.voiceMatters')}</h2></div><span className="live-badge"><i /> {t('diary.local')}</span></div>
        <p className="diary-intro">{todayEntryCount === 0 ? t('diary.checkinPrompt') : t('diary.checkinSaved').replace('{count}', String(todayEntryCount)).replace('{entries}', t(todayEntryCount === 1 ? 'diary.entrySingular' : 'diary.entryPlural'))}</p>
        <div className="diary-moods">{['Happy','Sad','Anxious','Stressed'].map((item) => <button type="button" key={item} className={mood === item ? 'selected' : ''} onClick={() => setMood(item)}><span>{item === 'Happy' ? '😊' : item === 'Sad' ? '😔' : item === 'Anxious' ? '😟' : '😣'}</span>{t(`diary.mood.${item.toLowerCase()}`)}</button>)}</div>
        <form onSubmit={saveEntry}>
          <label className="field-label">{t('diary.writePrompt')}<textarea ref={diaryInputRef} value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} rows={7} placeholder={t('diary.placeholder')} /></label>
          <div className="action-row"><button className="button primary" type="submit"><HeartHandshake size={16} /> {t(editingId ? 'diary.update' : 'diary.save')}</button><button className="button secondary" type="button" onClick={startVoice} disabled={listening}><Mic size={16} /> {t(listening ? 'diary.listening' : 'diary.addVoice')}</button>{entries.length > 0 && <button className="button secondary" type="button" onClick={() => downloadText(`safe-her-diary-${new Date().toISOString().slice(0,10)}.txt`, entries.map((entry) => `[${entry.createdAt}] ${t(`diary.mood.${entry.mood.toLowerCase()}`)}\n${entry.text}\n${t('diary.localPrompts')}: ${entry.concern}`).join('\n\n'))}><Download size={16} /> {t('diary.export')}</button>}</div>
          <p className="diary-voice-note" role="status">{voiceStatus || t('diary.voice.disclosure')}</p>
        </form>
        <div className="diary-disclaimer"><LockKeyhole size={16} /><span>{t('diary.privacyNotice')}</span></div>
      </section>
      <aside className="diary-side">
        <section className="panel"><div className="panel-heading"><div><span className="eyebrow">A SAFE SPACE TO BE HEARD</span><h2>You can talk without filing a case</h2></div></div><p>Share what is on your mind, explore options, or simply be heard. You decide what happens next.</p><button className="button primary full" type="button" onClick={() => onNavigate('wellness')}><HeartHandshake size={15} /> Open HER VOICE support</button><small className="diary-status-note">Local illustrative support only; no human listener or AI service is connected.</small></section>
        <section className="panel emergency-panel"><div className="panel-heading"><div><span className="eyebrow">{t('diary.emergencySafety')}</span><h2>{t('diary.feelUnsafe')}</h2></div></div><p>{t('diary.callWhenSafe')}</p><div className="diary-emergency-actions"><a className="button danger-outline" href="tel:112"><Phone size={15} /> {t('diary.emergency112')}</a><a className="button secondary" href="tel:181"><Phone size={15} /> {t('diary.womenHelpline181')}</a><a className="button secondary" href="tel:1091"><Phone size={15} /> {t('diary.womenPolice1091')}</a></div></section>
        <section className="panel diary-safety-status"><div className="panel-heading"><div><span className="eyebrow">{t('diary.localPrompts')}</span><h2>{t('diary.patternCheck')}</h2></div></div><div className="detail-row"><span>{t('diary.possibleConcerns')}</span><b>{possibleCount}</b></div><div className="detail-row"><span>{t('diary.seriousWarnings')}</span><b>{seriousCount}</b></div><p className="diary-status-note">{t('diary.patternDisclaimer')}</p></section>
      </aside>
    </div>
    <section className="panel diary-history"><div className="panel-heading"><div><span className="eyebrow">{t('diary.dailyEntries')}</span><h2>{t('diary.recent')}</h2></div><span className="draft-badge">{entries.length} {t('diary.saved')}</span></div>{entries.length ? entries.map((entry) => <article className="diary-entry" key={entry.id}><div className="diary-entry-head"><span><b>{t(`diary.mood.${entry.mood.toLowerCase()}`)}</b><small>{new Date(entry.createdAt).toLocaleString(language === 'hi' ? 'hi-IN' : undefined)}</small></span><span className={`diary-concern ${entry.concern}`}>{t(entry.concern === 'serious-concern' ? 'diary.safetyPrompt' : entry.concern === 'possible-harassment' ? 'diary.possibleConcern' : 'diary.normalEntry')}</span></div><p>{entry.text}</p>{entry.concern !== 'normal' && <div className="diary-entry-help"><AlertTriangle size={16} /><span>{t(entry.concern === 'serious-concern' ? 'diary.seriousHelp' : 'diary.possibleHelp')}</span></div>}<div className="case-actions"><button className="button secondary compact" onClick={() => editEntry(entry)}>{t('diary.edit')}</button><button className="button secondary compact delete-draft" onClick={() => removeEntry(entry.id)}><Trash2 size={14} /> {t('diary.delete')}</button></div></article>) : <div className="case-empty"><BookOpen size={28} /><b>{t('diary.emptyTitle')}</b><span>{t('diary.emptyBody')}</span></div>}</section>
  </>;
}

function HerWellness({ diaryEntries, onNavigate }: { diaryEntries: DiaryEntry[]; onNavigate: (id: string) => void }) {
  const [intent, setIntent] = useState<'listen' | 'guidance' | 'feelings'>('listen');
  const [message, setMessage] = useState('');
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'companion'; text: string }>>([]);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  function listenVoice() {
    const speechWindow = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) return;
    if (recognitionRef.current) return;
    const recognition = new Recognition();
    recognition.lang = SPEECH_LOCALES[document.documentElement.lang] || 'en-IN';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) setMessage((value) => `${value}${value ? ' ' : ''}${transcript}`);
    };
    recognition.onend = () => { recognitionRef.current = null; setListening(false); };
    recognition.onerror = () => { recognitionRef.current = null; setListening(false); };
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  function sendMessage(event: React.FormEvent) {
    event.preventDefault();
    const value = message.trim();
    if (!value) return;
    const normalized = value.toLowerCase();
    const serious = ['hurt me', 'kill me', 'weapon', 'immediate danger', 'following me', 'stalking'].some((term) => normalized.includes(term));
    const workplace = ['office', 'senior', 'boss', 'colleague', 'workplace', 'work', 'posh', 'salary'].some((term) => normalized.includes(term));
    let response: string;
    if (serious) {
      response = 'I am sorry this feels dangerous. If you are in immediate danger, move to a safer place if you can and call 112. You can also call 181 or 1091. This is a supportive local response, not an emergency service or a judgment about what happened.';
    } else if (intent === 'listen') {
      response = 'Thank you for telling me. You deserve to feel respected and you do not need to file a complaint or call this a legal case to deserve support. Would you like to tell me more, or prefer to save this in your private diary?';
    } else if (intent === 'feelings') {
      response = 'I hear how this may be affecting your wellbeing. You do not have to solve everything now. Consider one small grounding step, a trusted person, and rest. If distress feels overwhelming or you may be unsafe, contact a real human support service or emergency number.';
    } else if (workplace) {
      response = 'Workplace concerns can be addressed in more than one way. You can document facts, speak to a trusted person or counsellor, learn about your Internal Committee or Local Committee, or prepare an optional report—at a pace that feels safe.';
    } else {
      response = 'We can explore practical options without forcing a complaint. A useful next step is to separate what happened, how it affected you, what support you want, and whether you feel safe. You decide what to do.';
    }
    setMessages((items) => [...items, { role: 'user', text: value }, { role: 'companion', text: response }]);
    setMessage('');
  }

  const recentConcernCount = diaryEntries.filter((entry) => entry.concern !== 'normal').length;

  return <>
    <PageHeading eyebrow="HER WELLNESS · WOMEN'S MENTAL WELLBEING" title="HER WELLNESS" description="A private wellbeing and listening centre for emotional support, workplace concerns, practical guidance and safety planning." />
    <div className="report-safety sensitive-banner"><HeartHandshake size={19} /><span><b>A safe space to be heard</b><small>You do not need to file a complaint to deserve support. This local companion cannot diagnose conditions, replace therapy, contact authorities, or guarantee human monitoring.</small></span></div>
    <section className="wellness-feature-grid">
      <article className="panel wellness-feature-card"><span><MessageSquareWarning size={20} /></span><div><b>HER VOICE</b><h2>A safe space to be heard</h2><p>Share workplace stress, personal pressure, disrespect or fear without being pushed toward legal action.</p></div></article>
      <article className="panel wellness-feature-card"><span><HeartHandshake size={20} /></span><div><b>PRIVATE LISTENING</b><h2>Text or voice support</h2><p>Choose to be heard, share feelings, or explore practical options.</p></div></article>
      <article className="panel wellness-feature-card"><span><Users size={20} /></span><div><b>HUMAN SUPPORT</b><h2>Real counsellors</h2><p>Use verified helplines or qualified professionals. SAFE HER does not book or provide a therapist.</p></div></article>
    </section>
    <div className="diary-layout wellness-layout">
      <section className="panel her-voice-panel">
        <div className="panel-heading"><div><span className="eyebrow">ILLUSTRATIVE LOCAL COMPANION</span><h2>HER VOICE AI</h2></div><span className="live-badge"><i /> ON-DEVICE HEURISTICS</span></div>
        <div className="her-voice-choice" role="group" aria-label="Conversation preference">
          <button className={intent === 'listen' ? 'selected' : ''} onClick={() => setIntent('listen')}>Simply listen</button>
          <button className={intent === 'feelings' ? 'selected' : ''} onClick={() => setIntent('feelings')}>Talk about feelings</button>
          <button className={intent === 'guidance' ? 'selected' : ''} onClick={() => setIntent('guidance')}>Explore options</button>
        </div>
        <div className="her-voice-conversation" aria-live="polite">
          {messages.length ? messages.map((item, index) => <div className={`voice-message ${item.role}`} key={`${item.role}-${index}`}><b>{item.role === 'user' ? 'You' : 'HER VOICE'}</b><p>{item.text}</p></div>) : <div className="voice-welcome"><HeartHandshake size={25} /><b>I'm here to listen</b><span>You can share what happened without deciding to take action today.</span></div>}
        </div>
        <form onSubmit={sendMessage}>
          <label className="field-label">Share in your own words<textarea value={message} onChange={(event) => setMessage(event.target.value)} maxLength={4000} rows={5} placeholder="I've been feeling uncomfortable..." /></label>
          <div className="action-row"><button className="button primary" type="submit"><MessageSquareWarning size={16} /> Send safely</button><button className="button secondary" type="button" onClick={listenVoice} disabled={listening}><Mic size={16} /> {listening ? 'Listening…' : 'Use voice'}</button></div>
        </form>
      </section>
      <aside className="diary-side">
        <section className="panel wellness-summary"><div className="panel-heading"><div><span className="eyebrow">PRIVATE DAILY VIEW</span><h2>How you feel over time</h2></div></div><div className="detail-row"><span>Saved diary entries</span><b>{diaryEntries.length}</b></div><div className="detail-row"><span>Entries with local concern prompts</span><b>{recentConcernCount}</b></div><p>One entry or mood is not a diagnosis. Repeated concern prompts can help you consider support, but do not prove harassment or safety risk.</p><button className="button full secondary" onClick={() => onNavigate('diary')}><HeartHandshake size={15} /> Open My Safety Diary</button></section>
        <section className="panel emergency-panel"><div className="panel-heading"><div><span className="eyebrow">REAL HUMAN SUPPORT</span><h2>Emergency & wellbeing</h2></div></div><div className="diary-emergency-actions"><a className="button danger-outline" href="tel:112"><Phone size={15} /> 112 Emergency</a><a className="button secondary" href="tel:181"><Phone size={15} /> 181 Women Helpline</a><a className="button secondary" href="tel:1091"><Phone size={15} /> 1091 Women Police</a><a className="button secondary" href="tel:14416"><Phone size={15} /> Tele-MANAS 14416</a></div></section>
      </aside>
    </div>
    <section className="panel workplace-support"><div className="panel-heading"><div><span className="eyebrow">WORKPLACE WELLBEING · INDIA</span><h2>Support without forced reporting</h2></div></div><div className="workplace-support-grid">
      <article><b>Bullying or humiliation</b><span>Record facts, identify support, and consider an informal or confidential conversation.</span></article>
      <article><b>Unwanted personal comments</b><span>Preserve exact words and dates if comfortable. Seek workplace, union or professional guidance.</span></article>
      <article><b>Mental harassment</b><span>Use counselling and a trusted listener; legal action is optional and not required for support.</span></article>
      <article><b>Gender discrimination</b><span>Learn about workplace policies, POSH, your Internal Committee or applicable Local Committee.</span></article>
      <article><b>Sexual harassment</b><span>Seek immediate safety, a confidential adviser and official POSH or legal information. Do not force a complaint.</span></article>
      <article><b>Fear of retaliation</b><span>Discuss safety planning and confidentiality with a qualified professional or appropriate support channel.</span></article>
    </div><div className="action-row"><a className="button secondary" href="https://poshact.com/" target="_blank" rel="noreferrer"><ExternalLink size={15} /> POSH Act resource</a><button className="button primary" onClick={() => onNavigate('protection')}><ShieldCheck size={15} /> Optional report support</button></div></section>
  </>;
}

function IdentityPage({ onNavigate }: { onNavigate: (id: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [account, setAccount] = useState<{ email: string; display_name: string | null } | null>(null);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const [sessionRetry, setSessionRetry] = useState(0);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/v1/auth/me`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    }).then(async (response) => {
      if (response.status === 401) return null;
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof body?.detail === 'string' ? body.detail : 'Account service is unavailable.');
      return body as { email: string; display_name: string | null };
    }).then((currentAccount) => {
      if (active) {
        setAccount(currentAccount);
        setDisplayName(currentAccount?.display_name || '');
        setSessionError(false);
        if (currentAccount) setMessage('');
      }
    }).catch((error) => {
      if (active) {
        setSessionError(true);
        setMessage(accountRequestError(error));
      }
    }).finally(() => {
      if (active) setCheckingSession(false);
    });
    const retryWhenOnline = () => {
      if (navigator.onLine) {
        setCheckingSession(true);
        setSessionRetry((attempt) => attempt + 1);
      }
    };
    window.addEventListener('online', retryWhenOnline);
    window.addEventListener('focus', retryWhenOnline);
    return () => {
      active = false;
      window.removeEventListener('online', retryWhenOnline);
      window.removeEventListener('focus', retryWhenOnline);
    };
  }, [sessionRetry]);

  async function submitAccount(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === 'register' && password !== confirmPassword) {
      setMessage('Passwords do not match.');
      return;
    }
    setPending(true);
    setMessage('');
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/auth/${mode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          email: email.trim(),
          password,
          ...(mode === 'register' ? { display_name: displayName.trim() || null } : {}),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof body?.detail === 'string' ? body.detail : 'Account request failed. Please try again.');
      }
      const signedInAccount = body as { email: string; display_name: string | null };
      setAccount(signedInAccount);
      setDisplayName(signedInAccount.display_name || '');
      setSessionError(false);
      setPassword('');
      setConfirmPassword('');
      setMessage(mode === 'register' ? 'Account created and signed in.' : 'You are signed in.');
      onNavigate('dashboard');
    } catch (error) {
      if (error instanceof TypeError) setSessionError(true);
      setMessage(accountRequestError(error));
    } finally {
      setPending(false);
    }
  }

  async function saveDisplayName(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!account || !displayName.trim()) {
      setMessage('Enter a name to save.');
      return;
    }
    setPending(true);
    setMessage('');
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/auth/profile`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ display_name: displayName.trim() }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(typeof body?.detail === 'string' ? body.detail : 'Could not save your name. Please try again.');
      }
      const updatedAccount = body as { email: string; display_name: string | null };
      setAccount(updatedAccount);
      setDisplayName(updatedAccount.display_name || '');
      setMessage('Account name updated.');
    } catch (error) {
      if (error instanceof TypeError) setSessionError(true);
      setMessage(accountRequestError(error));
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    setPending(true);
    setMessage('');
    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(typeof body?.detail === 'string' ? body.detail : 'Could not sign out. Please try again.');
      }
      setAccount(null);
      setDisplayName('');
      setPassword('');
      setMessage('You are signed out.');
    } catch (error) {
      if (error instanceof TypeError) setSessionError(true);
      setMessage(accountRequestError(error));
    } finally {
      setPending(false);
    }
  }

  return <>
    <PageHeading eyebrow="ACCOUNT ACCESS" title="Email & password account" description="Standard account sign-in only. This does not verify government identity or connect to Aadhaar, DigiLocker, SMS, or OTP services. Outside localhost, use HTTPS." />
    <div className="report-safety"><LockKeyhole size={18} /><span><b>{checkingSession ? 'Checking account session' : account ? 'Account signed in' : 'Private account · signed out'}</b><small>{account ? `${account.display_name ? `${account.display_name} · ` : ''}${account.email}` : 'Create an account or sign in. Anonymous reporting remains available without an account.'}</small>{sessionError && <button className="button secondary compact" type="button" onClick={() => { setCheckingSession(true); setSessionRetry((attempt) => attempt + 1); }}>Retry account connection</button>}</span></div>
    <div className="report-grid">
      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">STANDARD ACCOUNT</span><h2>{account ? 'Your account' : mode === 'register' ? 'Create account' : 'Sign in'}</h2></div></div>
        {account ? <><form onSubmit={saveDisplayName}>
          <label className="field-label">Account name<input autoComplete="name" maxLength={80} required value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Enter your name" /></label>
          <div className="action-row"><button className="button primary" type="submit" disabled={pending || !displayName.trim()}>Save name</button><button className="button secondary" type="button" disabled={pending} onClick={signOut}>Sign out</button></div>
        </form></> : <form onSubmit={submitAccount}>
          {mode === 'register' && <label className="field-label">Display name (optional)<input autoComplete="name" maxLength={80} value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Your name" /></label>}
          <label className="field-label">Email address<input type="email" autoComplete="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
          <label className="field-label">Password<input type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={mode === 'register' ? 12 : 1} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === 'register' ? 'At least 12 characters' : 'Enter your password'} /></label>
          {mode === 'register' && <label className="field-label">Confirm password<input type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter the same password again" /></label>}
          <div className="action-row"><button className="button primary" type="submit" disabled={pending || checkingSession}>{pending ? 'Please wait…' : mode === 'register' ? 'Create account' : 'Sign in'}</button>
            <button className="button secondary" type="button" disabled={pending} onClick={() => { setMode(mode === 'register' ? 'login' : 'register'); setConfirmPassword(''); setMessage(''); }}>{mode === 'register' ? 'I already have an account' : 'Create a new account'}</button></div>
        </form>}
        {message && <p className="form-feedback" role="status">{message}</p>}
        <div className="privacy-note"><LockKeyhole size={18} /><p>Passwords are stored as salted, one-way hashes on the API. Use HTTPS outside localhost. Email ownership is not verified, and password recovery is not available yet. Diary entries and reports are not linked to or synced with this account.</p></div>
      </section>
      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">ACCOUNT DETAILS</span><h2>What this sign-in does</h2></div></div>
        <div className="identity-policy-row"><LockKeyhole size={19} /><div><b>Private password storage</b><span>The backend stores a salted password hash, never the original password.</span></div></div>
        <div className="identity-policy-row"><Activity size={19} /><div><b>Time-limited session</b><span>Sign-in sessions expire after 12 hours; signing out invalidates the current session.</span></div></div>
        <div className="identity-policy-row"><Fingerprint size={19} /><div><b>Not identity verification</b><span>An account does not prove a person's legal name, age, phone number, or government identity.</span></div></div>
        <div className="report-safety"><ShieldCheck size={18} /><span><b>Anonymous reporting stays available</b><small>You can continue without an account. Providing personal details in a report may identify you to its recipient.</small></span></div>
        <button className="button primary full" onClick={() => onNavigate('protection')}>Continue with anonymous reporting <ChevronRight size={15} /></button>
      </section>
    </div>
  </>;
}

function Reporting({ evidence, setEvidence, incidentDrafts, setIncidentDrafts, reportPrefill, reportCategoryPrefill, clearReportPrefill, clearCategoryPrefill }: {
  evidence: EvidenceRecord[];
  setEvidence: React.Dispatch<React.SetStateAction<EvidenceRecord[]>>;
  incidentDrafts: IncidentDraft[];
  setIncidentDrafts: React.Dispatch<React.SetStateAction<IncidentDraft[]>>;
  reportPrefill: string;
  reportCategoryPrefill: string;
  clearReportPrefill: () => void;
  clearCategoryPrefill: () => void;
}) {
  const [jurisdiction, setJurisdiction] = useState('India');
  const [category, setCategory] = useState('Online harassment / threats');
  const [reportingMode, setReportingMode] = useState<'anonymous' | 'confidential'>('anonymous');
  const [saveLocalDraft, setSaveLocalDraft] = useState(false);
  const [occurredAt, setOccurredAt] = useState('');
  const [location, setLocation] = useState('');
  const [reporterName, setReporterName] = useState('');
  const [incident, setIncident] = useState('');
  const [evidenceIds, setEvidenceIds] = useState<string[]>([]);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [evidenceError, setEvidenceError] = useState('');
  const [prepared, setPrepared] = useState<IncidentDraft | null>(null);
  useEffect(() => {
    if (!reportPrefill) return;
    setJurisdiction('India');
    setCategory('Image-based abuse');
    setIncident(reportPrefill);
    setPrepared(null);
    clearReportPrefill();
  }, [reportPrefill, clearReportPrefill]);
  useEffect(() => {
    if (!reportCategoryPrefill) return;
    setCategory(reportCategoryPrefill);
    setPrepared(null);
    clearCategoryPrefill();
  }, [reportCategoryPrefill, clearCategoryPrefill]);
  const official = jurisdiction === 'India'
    ? { title: 'National Cyber Crime Reporting Portal', phone: 'Emergency: 112', url: 'https://cybercrime.gov.in/' }
    : jurisdiction === 'United States'
      ? { title: 'FBI Internet Crime Complaint Center', phone: 'Emergency: 911', url: 'https://www.ic3.gov/' }
      : { title: 'Find your country’s official reporting authority', phone: 'Use your local emergency number', url: 'https://www.interpol.int/en/Contacts/Contact-INTERPOL' };

  function toggleEvidence(id: string) {
    setEvidenceIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  async function addEvidenceFiles(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = '';
    setEvidenceError('');
    if (!files.length) return;
    if (files.length > MAX_EVIDENCE_FILES) {
      setEvidenceError(`Select up to ${MAX_EVIDENCE_FILES} files at a time.`);
      return;
    }
    const unsupported = files.find((file) => !(
      (file.type.startsWith('image/') && file.type !== 'image/svg+xml') ||
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf')
    ));
    if (unsupported) {
      setEvidenceError(`${unsupported.name}: choose an image or PDF file.`);
      return;
    }
    const oversized = files.find((file) => file.size > MAX_EVIDENCE_FILE_SIZE);
    if (oversized) {
      setEvidenceError(`${oversized.name}: each file must be 25 MB or smaller.`);
      return;
    }

    setUploadingEvidence(true);
    try {
      const imported: EvidenceRecord[] = [];
      for (const file of files) {
        const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
        const hash = await sha256(file);
        await storeEvidenceFile(id, file);
        imported.push({
          id,
          name: file.name,
          type: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image'),
          size: file.size,
          hash,
          created: new Date().toISOString(),
          category: 'Incident evidence',
        });
      }
      setEvidence((items) => [...imported, ...items]);
      setEvidenceIds((ids) => [...new Set([...ids, ...imported.map((item) => item.id)])]);
      setPrepared(null);
    } catch (error) {
      setEvidenceError(error instanceof Error ? error.message : 'Evidence files could not be saved in this browser.');
    } finally {
      setUploadingEvidence(false);
    }
  }

  function prepare() {
    if (incident.trim().length < 20) return;
    const newDraft: IncidentDraft = {
      id: globalThis.crypto?.randomUUID?.() || String(Date.now()),
      reference: `SH-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      jurisdiction,
      category,
      reportingMode,
      occurredAt,
      location: location.trim(),
      narrative: incident.trim(),
      reporterName: reportingMode === 'confidential' ? reporterName.trim() : '',
      evidenceIds,
      createdAt: new Date().toISOString(),
      status: 'Draft - not submitted',
    };
    if (saveLocalDraft) setIncidentDrafts((drafts) => [newDraft, ...drafts]);
    setPrepared(newDraft);
  }

  return <>
    <PageHeading eyebrow="JURISDICTION-AWARE REPORTING" title="Incident & FIR preparation" description="Create a factual incident statement, review it and export it for your chosen authority. SAFE HER cannot register an FIR or submit a complaint." />
    <div className="report-safety notice-amber"><AlertTriangle size={18} /><span><b>Important:</b> This is a preparation aid, not a legal document or FIR. In India, police decide whether to register an FIR and which legal provisions apply. For immediate danger call 112.</span><div className="report-help-links"><a href="tel:112">112 Emergency</a><a href="tel:181">181 Women Helpline</a><a href="tel:1091">1091 Women Police</a></div></div>
    <div className="report-grid">
      <section className="panel">
        <div className="panel-heading"><div><span className="eyebrow">USER-REPORTED FACTS ONLY</span><h2>Prepare incident statement</h2></div></div>
        <div className="form-grid">
          <label className="field-label">Jurisdiction<select value={jurisdiction} onChange={(e) => { setJurisdiction(e.target.value); setPrepared(null); }}><option>India</option><option>United States</option><option>Other country</option></select></label>
          <label className="field-label">Incident category<select value={category} onChange={(e) => setCategory(e.target.value)}><option>Online harassment / threats</option><option>Cyberstalking</option><option>Impersonation</option><option>Blackmail / extortion</option><option>Image-based abuse</option><option>Physical safety concern</option><option>{financialFraudCategory}</option>{protectionCategories.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="field-label">Date and time (if known)<input type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} /></label>
          <label className="field-label">Location / platform (optional)<input maxLength={180} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Town, platform, or 'unknown'" /></label>
          <label className="field-label">Reporting mode<select value={reportingMode} onChange={(e) => { const mode = e.target.value as 'anonymous' | 'confidential'; setReportingMode(mode); if (mode === 'anonymous') setReporterName(''); setPrepared(null); }}><option value="anonymous">Anonymous draft · no name included</option><option value="confidential">Confidential draft · optional name</option></select></label>
          {reportingMode === 'confidential' && <label className="field-label">Reporter name (optional)<input maxLength={120} value={reporterName} onChange={(e) => setReporterName(e.target.value)} placeholder="As you want it shown in the draft" /></label>}
        </div>
        {category === financialFraudCategory && <div className="report-safety notice-amber"><AlertTriangle size={18} /><span><b>Financial report draft · no bank connection</b><small>SAFE HER cannot monitor transactions, freeze an account, reverse payments, or contact a bank. Use your bank’s official app or the number on your card; never share passwords, PINs, or OTPs here.</small></span></div>}
        {category === medicalCareConcernCategory && <div className="report-safety notice-amber"><AlertTriangle size={18} /><span><b>Unverified concern · no detection</b><small>SAFE HER cannot determine what happened during an examination or procedure. A category selection or lack of awareness during sedation is not proof. Include only facts you personally know; this draft is not sent automatically.</small></span></div>}
        <label className="field-label">What happened? Include only what you personally know. Note dates, times, exact words where safe, and what you did next.<textarea required minLength={20} maxLength={8000} value={incident} onChange={(e) => { setIncident(e.target.value); setPrepared(null); }} placeholder="Write a chronological, factual account. Separate what you observed from what you suspect. Do not include passwords or unnecessary intimate content." rows={7} /></label>
        <section className="evidence-select">
          <h3>Attach pictures, PDFs, or other image evidence</h3>
          <p>Files are kept on this device in this browser and are not sent to SAFE HER servers. Browser storage is not encrypted. The statement includes filenames and SHA-256 hashes; download the originals from Evidence Vault and attach them yourself when submitting externally.</p>
          <label className="evidence-upload">
            <span>{uploadingEvidence ? 'Adding files…' : 'Choose images or PDF files'}</span>
            <input type="file" accept="image/*,.pdf,application/pdf" multiple disabled={uploadingEvidence} onChange={addEvidenceFiles} />
            <small>Up to {MAX_EVIDENCE_FILES} files per selection · 25 MB maximum each · SVG is not supported</small>
          </label>
          {evidenceError && <p className="evidence-error" role="alert">{evidenceError}</p>}
          {evidence.length ? evidence.map((item) => <label key={item.id}><input type="checkbox" checked={evidenceIds.includes(item.id)} onChange={() => toggleEvidence(item.id)} /><span><b>{item.name}</b><small>{item.type || 'Unknown type'} · {Math.ceil(item.size / 1024)} KB · SHA-256 · {item.hash.slice(0, 20)}…</small></span></label>) : <small>No evidence files added yet.</small>}
        </section>
        <label className="toggle-row"><input type="checkbox" checked={saveLocalDraft} onChange={(e) => setSaveLocalDraft(e.target.checked)} /><span><b>Save a copy on this device</b><small>Optional. Browser storage is not encrypted. Leave this off for an in-memory draft that disappears when you leave this page.</small></span></label>
        <div className="report-safety sensitive-banner"><ShieldCheck size={17} /><span><b>Anonymous means no name is added by SAFE HER.</b><small>If you add identifying details or submit externally, you may no longer be anonymous. External authorities set their own reporting rules.</small></span></div>
        <div className="action-row"><button className="button primary" onClick={prepare} disabled={incident.trim().length < 20}><FileText size={16} /> Prepare report draft</button>{prepared && <span className="prepared"><Check size={15} /> {saveLocalDraft ? 'Saved locally · Not submitted' : 'In memory only · Not submitted'}</span>}</div>
        {prepared && <div className="report-preview"><b>Review before export · {prepared.reference} · {prepared.reportingMode}</b><pre>{makeIncidentStatement(prepared, evidence)}</pre><div className="action-row"><button className="button secondary" onClick={() => downloadText(`${prepared.reference}.txt`, makeIncidentStatement(prepared, evidence))}><Download size={15} /> Download statement</button><button className="button secondary" onClick={() => navigator.clipboard?.writeText(prepared.reference)}><Fingerprint size={15} /> Copy reference</button></div><small>This reference is generated by SAFE HER, not an authority case number. Review carefully. You choose if, when, and where to share this draft.</small></div>}
      </section>
      <section className="panel official-panel">
        <div className="panel-heading"><div><span className="eyebrow">OFFICIAL DESTINATION</span><h2>{jurisdiction}</h2></div></div>
        <div className="official-card"><span>{jurisdiction === 'India' ? <img src={DELHI_POLICE_EMBLEM_URL} alt="Delhi Police emblem" /> : <Globe2 size={22} />}</span><div><b>{official.title}</b><small>{official.phone}</small></div></div>
        <a className="button primary full" href={official.url} target="_blank" rel="noreferrer"><ChevronRight size={16} /> Open official channel</a>
        <div className="report-safety"><ShieldCheck size={18} /><span><b>Human-controlled reporting</b><small>No complaint or evidence is sent by SAFE HER.</small></span></div>
        <div className="workflow-steps"><span><b>01</b> Write your account</span><span><b>02</b> Review & export</span><span><b>03</b> Submit yourself if you choose</span></div>
        <h3 className="subheading">Saved drafts · {incidentDrafts.length}</h3>
        {incidentDrafts.slice(0, 3).map((draft) => <div className="draft-list-item" key={draft.id}><FileText size={16} /><div><b>{draft.reference}</b><small>{draft.category} · Not submitted</small></div></div>)}
      </section>
    </div>
  </>;
}

function CasesPage({ incidentDrafts, setIncidentDrafts, evidence, onNavigate }: {
  incidentDrafts: IncidentDraft[];
  setIncidentDrafts: React.Dispatch<React.SetStateAction<IncidentDraft[]>>;
  evidence: EvidenceRecord[];
  onNavigate: (id: string) => void;
}) {
  function removeDraft(id: string) {
    if (!window.confirm('Delete this locally saved draft? This cannot be undone.')) return;
    setIncidentDrafts((drafts) => drafts.filter((draft) => draft.id !== id));
  }
  return <>
    <PageHeading eyebrow="CASE MANAGEMENT" title="Cases & FIR drafts" description="A private, on-device workspace for user-reported incidents. Drafts are not submitted or verified by authorities." action={<button className="button primary" onClick={() => onNavigate('report')}><Plus size={16} /> New incident draft</button>} />
    <div className="case-workflow"><div className="case-step"><span>1</span><b>Record facts</b><small>Your own account, dates and context</small></div><ChevronRight size={17} /><div className="case-step"><span>2</span><b>Preserve evidence</b><small>Originals unchanged; hashes for integrity</small></div><ChevronRight size={17} /><div className="case-step"><span>3</span><b>Review & choose</b><small>You control whether to contact authorities</small></div></div>
    <section className="panel case-list-panel"><div className="panel-heading"><div><span className="eyebrow">LOCAL CASE FILES</span><h2>{incidentDrafts.length} saved draft{incidentDrafts.length === 1 ? '' : 's'}</h2></div><span className="local-only-badge"><LockKeyhole size={13} /> THIS BROWSER ONLY</span></div>
      {incidentDrafts.length ? incidentDrafts.map((draft) => <article className="case-card" key={draft.id}><div className="case-card-top"><span className="case-icon"><FileText size={18} /></span><div><b>{draft.reference}</b><small>{draft.category} · {draft.jurisdiction}</small></div><span className="draft-badge">{draft.status}</span></div><div className="case-facts"><span><b>Occurred</b>{draft.occurredAt ? new Date(draft.occurredAt).toLocaleString() : 'Not specified'}</span><span><b>Location</b>{draft.location || 'Not specified'}</span><span><b>Evidence references</b>{draft.evidenceIds.length}</span></div><p>{draft.narrative}</p><div className="case-actions"><button className="button secondary compact" onClick={() => downloadText(`${draft.reference}.txt`, makeIncidentStatement(draft, evidence))}><Download size={14} /> Export statement</button><button className="button secondary compact delete-draft" onClick={() => removeDraft(draft.id)}><Trash2 size={14} /> Delete draft</button></div></article>) : <div className="case-empty"><div><FileText size={28} /></div><b>No incident drafts yet</b><span>Start a new draft when you are ready. You can save, review, export, and delete it from this device.</span><button className="button primary" onClick={() => onNavigate('report')}><Plus size={15} /> Create incident draft</button></div>}
    </section>
  </>;
}

function TrustedContacts({ contacts, setContacts, setToast }: {
  contacts: TrustedContact[];
  setContacts: React.Dispatch<React.SetStateAction<TrustedContact[]>>;
  setToast: (message: string) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('Trusted contact');
  function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setContacts((items) => [...items, { id: globalThis.crypto?.randomUUID?.() || String(Date.now()), name: name.trim(), phone: phone.trim(), relation }]);
    setName(''); setPhone('');
    setToast('Trusted contact saved on this device');
  }
  function remove(id: string) {
    setContacts((items) => items.filter((item) => item.id !== id));
    setToast('Trusted contact removed');
  }
  return <>
    <PageHeading eyebrow="CONSENT-BASED SUPPORT" title="Trusted Contacts" description="Save people you trust. The app only initiates a call or message when you choose." />
    <div className="guard-grid">
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">ADD CONTACT</span><h2>New trusted contact</h2></div></div><form onSubmit={add}><label className="field-label">Name<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" /></label><label className="field-label">Phone number<input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 00000 00000" /></label><label className="field-label">Relationship<select value={relation} onChange={(e) => setRelation(e.target.value)}><option>Trusted contact</option><option>Family</option><option>Friend</option><option>Legal adviser</option><option>Emergency</option></select></label><button className="button primary"><Plus size={16} /> Save contact</button></form></section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">YOUR NETWORK</span><h2>Saved contacts</h2></div></div>{contacts.length ? contacts.map((contact) => <div className="contact-card" key={contact.id}><span><Users size={17} /></span><div><b>{contact.name}</b><small>{contact.relation} · {contact.phone}</small></div><a className="icon-button" href={`tel:${encodeURIComponent(contact.phone)}`} aria-label={`Call ${contact.name}`}><Phone size={16} /></a><button className="icon-button delete" onClick={() => remove(contact.id)} aria-label={`Delete ${contact.name}`}><Trash2 size={16} /></button></div>) : <div className="empty-result"><Users size={34} /><b>No trusted contacts</b><span>Add a person you would want to involve during an emergency.</span></div>}</section>
    </div>
  </>;
}

function SettingsPage() {
  const [safeMode, setSafeMode] = useState(() => readStore('nyra-safe-mode', true));
  const [compact, setCompact] = useState(() => readStore('nyra-compact', false));
  useEffect(() => localStorage.setItem('nyra-safe-mode', JSON.stringify(safeMode)), [safeMode]);
  useEffect(() => {
    localStorage.setItem('nyra-compact', JSON.stringify(compact));
    document.documentElement.classList.toggle('compact-mode', compact);
  }, [compact]);
  return <>
    <PageHeading eyebrow="CONTROL CENTER" title="Privacy & Settings" description="Control local preferences and understand the prototype boundaries." />
    <div className="guard-grid">
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">PROTECTION PREFERENCES</span><h2>Privacy controls</h2></div></div><label className="toggle-row"><input type="checkbox" checked={safeMode} onChange={(e) => setSafeMode(e.target.checked)} /><span><b>Require explicit safety confirmation</b><small>Keep external calls and report submission as separate, user-approved actions.</small></span></label><label className="toggle-row"><input type="checkbox" checked={compact} onChange={(e) => setCompact(e.target.checked)} /><span><b>Compact interface</b><small>Reduce card spacing on this device.</small></span></label></section>
      <section className="panel"><div className="panel-heading"><div><span className="eyebrow">SERVICE STATUS</span><h2>SAFE HER prototype</h2></div></div><div className="privacy-note"><ShieldCheck size={18} /><p>No real AI model, police API, account-backend service, SMS OTP, passkey, or identity verification is connected. The identity screen is a preview; evidence is stored as local metadata and SHA-256 records.</p></div><div className="privacy-note"><LockKeyhole size={18} /><p>Do not use a shared or monitored device for sensitive drafts. Local browser storage is not encrypted, and quick exit does not erase browser or network records.</p></div></section>
    </div>
  </>;
}

export default App;
