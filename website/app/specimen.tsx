import { agents } from "../../src/agents/catalog";
import { serializeConfig, serializeLock } from "../../src/config/state";
import { DownGlyph } from "./linework";

const configSpecimen = serializeConfig({
  version: 1,
  technologies: ["nextjs", "typescript"],
  agents: ["claude-code", "codex"],
  skills: [],
  excludedSkills: [],
});
const lockSpecimen = serializeLock({ lockfileVersion: 1, skills: {} });
export function SpecimenPlan() {
  return (
    <figure className="specimen">
      <div className="specimen-frame">
        <div className="specimen-inner">
          <div className="sheet-head">
            <span className="sheet-title">
              Plan preview <span aria-hidden="true">·</span> No. 0001
            </span>
            <span className="stamp stamp-synthetic">Synthetic specimen</span>
          </div>

          <div className="sheet-body">
            <div className="ledger-stage">
              <div className="stage-head">
                <span className="stage-num" aria-hidden="true">
                  01
                </span>
                <h3>Detect</h3>
              </div>
              <div className="stage-body">
                <div className="ledger-row">
                  <code className="tech-id">nextjs</code>
                  <span className="ledger-detail">
                    <code>next</code> in package.json, next.config.ts
                  </span>
                </div>
                <div className="ledger-row">
                  <code className="tech-id">typescript</code>
                  <span className="ledger-detail">
                    <code>tsconfig.json</code>
                  </span>
                </div>
                <p className="stage-note">
                  Local files only. No project scripts executed.
                </p>
              </div>
            </div>

            <div className="ledger-stage">
              <div className="stage-head">
                <span className="stage-num" aria-hidden="true">
                  02
                </span>
                <h3>Choose</h3>
              </div>
              <div className="stage-body">
                <div className="ledger-row">
                  <code className="tech-id">claude-code</code>
                  <span className="ledger-detail">
                    <code>{agents["claude-code"].root}/</code>
                  </span>
                </div>
                <div className="ledger-row">
                  <code className="tech-id">codex</code>
                  <span className="ledger-detail">
                    <code>{agents.codex.root}/</code>
                  </span>
                </div>
                <p className="stage-note">
                  Shared destinations are explained before approval.
                </p>
              </div>
            </div>

            <div className="ledger-stage">
              <div className="stage-head">
                <span className="stage-num" aria-hidden="true">
                  03
                </span>
                <h3>Preview</h3>
              </div>
              <div className="stage-body">
                <div className="op-row">
                  <span className="op-tag op-create">Create</span>
                  <div className="op-main">
                    <code className="op-file">skillbind.json</code>
                    <span>
                      version 1 <span aria-hidden="true">·</span> 2 technologies{" "}
                      <span aria-hidden="true">·</span> 2 agents{" "}
                      <span aria-hidden="true">·</span> 0 skills
                    </span>
                  </div>
                </div>
                <div className="op-row">
                  <span className="op-tag op-create">Create</span>
                  <div className="op-main">
                    <code className="op-file">skillbind-lock.json</code>
                    <span>
                      lockfileVersion 1 <span aria-hidden="true">·</span>{" "}
                      skills: <code>{"{}"}</code>
                    </span>
                  </div>
                </div>
                <div className="op-row">
                  <span className="op-tag op-skip">Skip</span>
                  <div className="op-main">
                    <code className="op-file">skill files</code>
                    <span>0 pins in this example</span>
                  </div>
                </div>

                <details className="specimen-details">
                  <summary>
                    <span>Inspect the two state files</span>
                    <DownGlyph />
                  </summary>
                  <div className="specimen-code">
                    <div>
                      <span className="code-label">skillbind.json</span>
                      <pre>
                        <code>{configSpecimen}</code>
                      </pre>
                    </div>
                    <div>
                      <span className="code-label">skillbind-lock.json</span>
                      <pre>
                        <code>{lockSpecimen}</code>
                      </pre>
                    </div>
                  </div>
                </details>
              </div>
            </div>

            <div className="specimen-result">
              <div className="result-copy">
                <span className="mono-label">On approval</span>
                <p>
                  2 state files created. 0 skill files written. Project scripts
                  never run.
                </p>
                <p className="result-sub">
                  Cancel before approval leaves every project byte untouched.
                </p>
              </div>
              <span className="stamp stamp-notwritten">Not written yet</span>
            </div>
          </div>
        </div>
      </div>
      <figcaption>
        The CLI generates these example files from a synthetic project with no
        skills selected. Expand the preview to inspect both files.
      </figcaption>
    </figure>
  );
}
