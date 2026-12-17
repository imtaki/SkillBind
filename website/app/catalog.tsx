import { join } from "node:path";
import { agents } from "../../src/agents/catalog";
import { loadCatalog } from "../../src/registry/catalog";

const { technologies, skills } = loadCatalog(
  join(process.cwd(), "..", "registry"),
);
export const pinCount = skills.length;
const targets = Object.values(agents);

function groupNames(entries: { group: string; name: string }[]) {
  const groups = new Map<string, string[]>();
  for (const { group, name } of entries) {
    const names = groups.get(group) ?? [];
    names.push(name);
    groups.set(group, names);
  }
  return [...groups].map(([group, names]) => ({
    group,
    count: names.length,
    names: names.sort((a, b) => a.localeCompare(b, "en")).join(", "),
  }));
}
const coverage = groupNames(
  technologies.map(({ category, name }) => ({
    group:
      category === "orm"
        ? "ORM"
        : category.charAt(0).toUpperCase() + category.slice(1),
    name,
  })),
).sort((a, b) => a.group.localeCompare(b.group, "en"));
const agentRows = groupNames(
  targets.map(({ root, label }) => ({ group: `${root}/`, name: label })),
);

export function RegisterBar() {
  return (
    <div className="register-bar">
      <div className="register-inner">
        <dl className="register" aria-label="Project status">
          <div className="reg">
            <dt>Technologies mapped</dt>
            <dd>{technologies.length}</dd>
          </div>
          <div className="reg">
            <dt>Approved skill pins</dt>
            <dd>{pinCount}</dd>
          </div>
          <div className="reg">
            <dt>Agent targets</dt>
            <dd>{targets.length}</dd>
          </div>
          <div className="reg">
            <dt>Catalog under human review</dt>
            <dd className="reg-stamp-wrap">
              <span className="review-stamp">In review</span>
            </dd>
          </div>
        </dl>
        <div className="register-agents">
          <span className="register-agents-label">Configured targets</span>
          <span className="register-agents-list">
            {targets.map(({ label }) => label).join(" · ")}
          </span>
        </div>
      </div>
    </div>
  );
}

export function CatalogSection() {
  return (
    <section
      className="section catalog-section"
      id="catalog-status"
      aria-labelledby="catalog-title"
    >
      <div className="container">
        <div className="section-head">
          <h2 id="catalog-title">What is mapped, and what is not.</h2>
          <p className="section-intro">
            SkillBind checks for {technologies.length} technologies in{" "}
            {coverage.length} categories using local project files. Each skill
            source requires human review.
          </p>
        </div>

        <div className="catalog-grid">
          <div className="ledger-panel coverage-panel">
            <div className="ledger-panel-inner">
              <div className="panel-head">
                <span className="panel-title">Technology coverage</span>
                <span className="panel-meta">
                  {technologies.length} records{" "}
                  <span aria-hidden="true">·</span> {coverage.length}
                  categories
                </span>
              </div>
              <div className="table-scroll">
                <table className="coverage-table">
                  <caption className="sr-only">
                    Bundled technology records by category
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col">Records</th>
                      <th scope="col">Technologies mapped</th>
                    </tr>
                  </thead>
                  <tbody>
                    {coverage.map((row) => (
                      <tr key={row.group}>
                        <th scope="row">{row.group}</th>
                        <td className="coverage-count">{row.count}</td>
                        <td>{row.names}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="catalog-side">
            <aside
              className="ledger-panel status-panel"
              aria-labelledby="review-status-title"
            >
              <div className="ledger-panel-inner">
                <div className="panel-head">
                  <span className="panel-title" id="review-status-title">
                    Catalog status
                  </span>
                  <span className="panel-meta">Issue 0001</span>
                </div>
                <div className="status-panel-body">
                  <span className="stamp stamp-review">
                    Under human source review
                  </span>
                  <p className="status-lead">
                    {pinCount === 0 && "No skill source is approved yet. "}
                    Reviewers check the revision, license, notices, file hash
                    and applicability before approving a source.
                  </p>
                  <dl className="status-facts">
                    <div>
                      <dt>Approved skill pins</dt>
                      <dd>{pinCount}</dd>
                    </div>
                    <div>
                      <dt>Planned 0.1 skill range</dt>
                      <dd>8–15 reviewed pins</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </aside>

            <div className="ledger-panel agents-panel">
              <div className="ledger-panel-inner">
                <div className="panel-head">
                  <span className="panel-title">Agent targets</span>
                  <span className="panel-meta">
                    {targets.length} configured targets
                  </span>
                </div>
                <div className="table-scroll">
                  <table className="agents-table">
                    <caption className="sr-only">
                      Skill installation roots for configured targets
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Skill root</th>
                        <th scope="col">Agents</th>
                        <th scope="col">Scope</th>
                      </tr>
                    </thead>
                    <tbody>
                      {agentRows.map((row) => (
                        <tr key={row.group}>
                          <td>
                            <code className="root-path">{row.group}</code>
                          </td>
                          <td>{row.names}</td>
                          <td className="agent-scope">
                            {row.count > 1 ? "Shared" : "Dedicated"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="panel-note">
                  SkillBind installs one copy per shared directory. These paths
                  describe the CLI configuration. Discovery by each agent still
                  needs verification.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
