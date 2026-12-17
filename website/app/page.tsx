import { CatalogSection, pinCount, RegisterBar } from "./catalog";
import { COMMAND } from "./command";
import { CopyCommand } from "./copy-command";
import { ArrowDown, ArrowUpRight, artwork, SeamBand } from "./linework";
import { SpecimenPlan } from "./specimen";

const repository = "https://github.com/imtaki/SkillBind";

const proofSteps = [
  { step: "01", title: "Detect", detail: "Next.js, TypeScript" },
  { step: "02", title: "Choose", detail: "Claude Code, Codex" },
  { step: "03", title: "Preview", detail: "2 state files, 0 pins" },
  { step: "04", title: "Approve", detail: "nothing written yet" },
];

const checkpoints = [
  {
    step: "01",
    title: "Detect",
    copy: "Read a bounded set of local project files and group the evidence by category. Empty or ambiguous projects open the picker instead of guessing.",
    label: "Inputs",
    detail: "Package manifests, config files and bounded source signals.",
  },
  {
    step: "02",
    title: "Choose",
    copy: "Keep or edit the detected stack, then choose one or more agent targets. Shared destinations and missing coverage are explained before any recommendation is offered.",
    label: "Targets",
    detail: "Claude Code, Codex, Cursor, GitHub Copilot and OpenCode.",
  },
  {
    step: "03",
    title: "Preview",
    copy: "Review every planned operation grouped by target: skill files and resources, state files, adoptions, backups and removals. Conflicts must be resolved before approval.",
    label: "Plan",
    detail: "skillbind.json, skillbind-lock.json and every agent skill root.",
  },
  {
    step: "04",
    title: "Approve",
    copy: "Apply only the plan you reviewed. Cancel before approval leaves project bytes untouched. Later restores validate the locked graph and every expected file hash.",
    label: "Guarantees",
    detail: "Pinned commits, sha256 integrity and verified backups.",
  },
];

const inspectionClauses = [
  {
    mark: "Source",
    title: "Reviewed sources only",
    copy: "A skill is installed only from a reviewed public GitHub owner/repository, path, commit, name and integrity tuple in the bundled catalog or approved history. Arbitrary URLs, local paths and overrides are rejected.",
  },
  {
    mark: "Pin",
    title: "Pinned and hashed",
    copy: "Each approved skill locks a reviewed commit and a sha256 payload hash. Restore checks every physical copy against the same expected bytes and never silently replaces different content.",
  },
  {
    mark: "Own",
    title: "Your files stay yours",
    copy: "Managed files carry ownership. Unmanaged content needs an explicit adoption or backup decision, modified files are never silently replaced, and an unresolved conflict stops the plan.",
  },
  {
    mark: "Local",
    title: "No hidden services",
    copy: "No account, telemetry, runtime service, AI inference or global installs. Project configuration and downloaded scripts are never executed.",
  },
];

function BrandSeal() {
  return (
    <a className="brand" href="#top" aria-label="SkillBind, back to top">
      <span className="brand-seal" aria-hidden="true">
        SB
      </span>
      <span className="brand-name">SkillBind</span>
    </a>
  );
}

function SectionProof() {
  return (
    <div className="hero-proof">
      <p className="proof-label">
        Specimen proof <span aria-hidden="true">·</span> Illustrative plan, not
        a live catalog entry
      </p>
      <ol className="proof-row">
        {proofSteps.map((item) => (
          <li key={item.step} className="proof-step">
            <span className="proof-num" aria-hidden="true">
              {item.step}
            </span>
            <span className="proof-text">
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function Home() {
  return (
    <div className="page" id="top">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <header className="site-header">
        <div className="site-header-inner">
          <BrandSeal />
          <nav className="site-nav" aria-label="Primary">
            <a href="#how-it-works">How it works</a>
            <a href="#catalog-status">Catalog status</a>
            <a
              className="nav-github"
              href={repository}
              target="_blank"
              rel="noreferrer"
            >
              GitHub <ArrowUpRight size={15} />
            </a>
          </nav>
        </div>
      </header>

      <main id="main-content">
        <section className="hero" aria-labelledby="hero-title">
          <svg
            className="hero-rosette"
            viewBox="0 0 900 900"
            aria-hidden="true"
            focusable="false"
          >
            <use href={`${artwork}#rosette-engraving`} />
          </svg>
          <span className="hero-serial" aria-hidden="true">
            SKB <span aria-hidden="true">·</span> 000001{" "}
            <span aria-hidden="true">·</span> In development
          </span>

          <div className="hero-main">
            <div className="hero-copy">
              <h1 id="hero-title">
                <span className="hero-line">Know what</span>{" "}
                <span className="hero-line">your agent</span>{" "}
                <span className="hero-line hero-accent">is told.</span>
              </h1>
              <p className="hero-lede">
                SkillBind matches your stack to{" "}
                <strong>reviewed coding-agent skills</strong>, explains every
                recommendation, and shows every file before it is written.
              </p>
            </div>

            <div className="slip-wrap">
              <aside className="clearing-slip" aria-labelledby="slip-title">
                <h2 id="slip-title">Start a reviewed setup in your project.</h2>
                <div className="slip-top">
                  <span>Clearing slip</span>
                  <span className="slip-number">No. 0001</span>
                </div>
                <p className="slip-command">
                  <span className="slip-prompt" aria-hidden="true">
                    $
                  </span>
                  <code id="init-command">{COMMAND}</code>
                </p>
                <CopyCommand hint="Run locally" commandId="init-command" />
                <p className="slip-meta">
                  Open source <span aria-hidden="true">·</span> Local first{" "}
                  <span aria-hidden="true">·</span> No telemetry
                </p>
                <p className="slip-release">
                  Pre-release: npm publication is pending. <code>init</code> is
                  the implemented alpha entry point in the source repository.
                </p>
              </aside>
            </div>
          </div>

          <SectionProof />
          <RegisterBar />
        </section>

        <SeamBand />

        <div className="paper-world">
          <section
            className="section plan-section"
            aria-labelledby="plan-title"
          >
            <div className="container plan-grid">
              <div className="plan-intro">
                <h2 id="plan-title">
                  See the whole plan before a file is touched.
                </h2>
                <p className="lead-body">
                  SkillBind turns local project evidence into a deterministic
                  plan. Each recommendation carries its reason and destination,
                  and the CLI shows every planned operation before it asks for
                  approval.
                </p>
                <p className="body-copy">
                  Changes are grouped by target: skill files and resources,
                  state files, adoptions, backups and removals. A conflict
                  blocks the operation until you resolve it, and cancelling
                  before approval leaves project bytes untouched.
                </p>
                <a className="text-link" href="#how-it-works">
                  Follow the four checkpoints <ArrowDown size={15} />
                </a>
              </div>
              <SpecimenPlan />
            </div>
          </section>

          <section
            className="section how-section"
            id="how-it-works"
            aria-labelledby="how-title"
          >
            <div className="container">
              <div className="section-head">
                <h2 id="how-title">
                  Four checkpoints before anything is written.
                </h2>
                <p className="section-intro">
                  The CLI works like a clearing desk: confirm the inputs, choose
                  the agents, inspect the exact plan, then approve. Everything
                  before the final confirmation is local, deterministic and free
                  of project writes.
                </p>
              </div>

              <ol className="schedule">
                {checkpoints.map((item) => (
                  <li key={item.step} className="schedule-row">
                    <span className="schedule-num" aria-hidden="true">
                      {item.step}
                    </span>
                    <div className="schedule-main">
                      <h3>{item.title}</h3>
                      <p>{item.copy}</p>
                    </div>
                    <div className="schedule-aside">
                      <span className="mono-label">{item.label}</span>
                      <p>{item.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <section
            className="section inspection-section"
            id="verification"
            aria-labelledby="verification-title"
          >
            <div className="container inspection-grid">
              <div className="inspection-intro">
                <h2 id="verification-title">
                  Reviewed at the source. Checked in your project.
                </h2>
                <p className="lead-body">
                  Skills enter the bundled catalog only after a human review
                  records the source revision, license, notices, integrity hash
                  and applicability. The same discipline carries into every
                  install and restore.
                </p>
                <p className="body-copy">
                  The installer checks downloaded files against the approved
                  hash before writing. If a write fails, the transaction
                  attempts to restore the previous files.
                </p>
                <a
                  className="text-link"
                  href={repository}
                  target="_blank"
                  rel="noreferrer"
                >
                  Read the source on GitHub <ArrowUpRight size={15} />
                </a>
              </div>

              <div className="inspection-panel">
                <div className="inspection-frame">
                  <svg
                    className="panel-watermark"
                    viewBox="0 0 900 900"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <use href={`${artwork}#rosette-engraving`} />
                  </svg>
                  <div className="inspection-inner">
                    <div className="sheet-head">
                      <span className="sheet-title">
                        Certificate of inspection
                      </span>
                      <span className="sheet-meta">Review rules</span>
                    </div>
                    <ol className="clauses">
                      {inspectionClauses.map((clause) => (
                        <li key={clause.mark} className="clause">
                          <span className="clause-mark">{clause.mark}</span>
                          <div className="clause-body">
                            <h3>{clause.title}</h3>
                            <p>{clause.copy}</p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <CatalogSection />
        </div>

        <section className="closing" aria-labelledby="closing-title">
          <svg
            className="closing-rosette"
            viewBox="0 0 900 900"
            aria-hidden="true"
            focusable="false"
          >
            <use href={`${artwork}#rosette-engraving`} />
          </svg>
          <div className="container closing-grid">
            <div className="closing-copy">
              <h2 id="closing-title">
                Built in the open, still in pre-release.
              </h2>
              <p className="closing-lead">
                Planning, the alpha installer and interactive <code>init</code>{" "}
                are implemented in the source repository. The TypeScript CLI
                separates dependency resolution from filesystem writes so the
                same plan drives preview and installation.
              </p>
              <div className="closing-actions">
                <div className="closing-command">
                  <span className="closing-prompt" aria-hidden="true">
                    $
                  </span>
                  <code id="closing-command">{COMMAND}</code>
                </div>
                <div className="closing-buttons">
                  <CopyCommand hint={COMMAND} commandId="closing-command" />
                  <a
                    className="button-ghost"
                    href={repository}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open GitHub <ArrowUpRight size={16} />
                  </a>
                </div>
              </div>
              <p className="closing-note">
                No account. No telemetry. No runtime service. No global
                installs.
              </p>
            </div>

            <aside className="status-record" aria-labelledby="record-title">
              <div className="record-head">
                <span id="record-title">Status record</span>
                <span>
                  SKB <span aria-hidden="true">·</span> 000001
                </span>
              </div>
              <dl className="record-list">
                <div>
                  <dt>Release</dt>
                  <dd>Pre-release alpha</dd>
                </div>
                <div>
                  <dt>npm package</dt>
                  <dd>Not yet published</dd>
                </div>
                <div>
                  <dt>Working entry point</dt>
                  <dd>
                    <code>init</code> in a TTY
                  </dd>
                </div>
                <div>
                  <dt>Lifecycle commands</dt>
                  <dd>Six available in the source CLI</dd>
                </div>
                <div>
                  <dt>Approved skill pins</dt>
                  <dd>{pinCount}</dd>
                </div>
                <div>
                  <dt>License</dt>
                  <dd>MIT</dd>
                </div>
              </dl>
            </aside>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-inner">
          <BrandSeal />
          <p className="footer-note">
            Built by <a href="https://github.com/imtaki">@imtaki</a> · MIT
            licensed <span aria-hidden="true">·</span> © 2026 SkillBind
            contributors
          </p>
          <nav className="footer-nav" aria-label="Footer">
            <a href="#how-it-works">How it works</a>
            <a href="#catalog-status">Catalog status</a>
            <a href={repository} target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight size={14} />
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
