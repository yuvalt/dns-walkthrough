import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { compare, normalizeCurrent, parseGuide, plan, type Action, type CurrentRecord, type Guide, type Part, type Plan, type PlannedStep } from '../../src/index.ts';
import { StepPicture } from '../../src/react/index.ts';
import { SCENARIOS, WEBSITE } from '../../test/scenarios.ts';
import godaddyJson from '../../guides/godaddy/guide.json' with { type: 'json' };
import namecheapJson from '../../guides/namecheap/guide.json' with { type: 'json' };
import squarespaceJson from '../../guides/squarespace/guide.json' with { type: 'json' };

/*
 * The whole walk-through, as a product would build it around the package: an intro, the steps
 * with their pictures, values to copy, a floating card, and a live status. The product's own
 * check is simulated: a finished change shows up a little later, the way DNS catches up.
 */

const GUIDES: Record<string, Guide> = {
  godaddy: parseGuide(godaddyJson),
  namecheap: parseGuide(namecheapJson),
  squarespace: parseGuide(squarespaceJson),
};

/** How long the simulated check takes to see a saved change. */
const CATCH_UP_MS = 15_000;

/** A record's change applied to what the domain has: what the check sees once DNS catches up. */
function applyAction(current: CurrentRecord[], a: Action): CurrentRecord[] {
  if (a.kind === 'remove') return current.filter((c) => !(c.type === a.record.type && c.name === a.record.name && c.value === a.record.value));
  if (a.kind === 'edit') return [...current.filter((c) => !(c.type === a.from!.type && c.name === a.from!.name && c.value === a.from!.value)), a.record];
  return [...current, a.record];
}

function Text({ parts }: { parts: Part[] }) {
  return (
    <>
      {parts.map((p, i) => (typeof p === 'string' ? <span key={i}>{p}</span> : <code key={i} className="chip">{p.text}</code>))}
    </>
  );
}

function Values({ step }: { step: PlannedStep }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (step.values.length === 0) return null;

  const copy = (v: string) => {
    navigator.clipboard.writeText(v).then(() => setCopied(v), () => setCopied(null));
  };

  return (
    <div className="values">
      {step.values.map((v) => (
        <div className="value" key={v.field}>
          <span className="k">{v.label}</span>
          <span className="v">{v.copy}</span>
          <button type="button" onClick={() => copy(v.copy)}>{copied === v.copy ? 'Copied' : 'Copy'}</button>
        </div>
      ))}
    </div>
  );
}

/** The step card's content, shared by the page and the floating window. */
function StepBody({ step, index, total, compact }: { step: PlannedStep; index: number; total: number; compact?: boolean }) {
  return (
    <>
      <p className="count">Step {index + 1} of {total}</p>
      <p className="step-text"><Text parts={step.text} /></p>
      {step.tip && !compact && <p className="tip"><Text parts={step.tip} /></p>}
      <Values step={step} />
    </>
  );
}

/** A small window that stays above the host's tab, where the browser allows it. */
function FloatingCard({ win, children }: { win: Window; children: ReactNode }) {
  return createPortal(<div className="mini">{children}</div>, win.document.body);
}

async function openFloatingWindow(): Promise<Window | null> {
  const dpip = (window as unknown as { documentPictureInPicture?: { requestWindow(o: { width: number; height: number }): Promise<Window> } }).documentPictureInPicture;
  if (!dpip) return null;

  const win = await dpip.requestWindow({ width: 380, height: 460 });

  // The floating window starts blank: give it this page's styles.
  for (const sheet of [...document.styleSheets]) {
    try {
      const style = win.document.createElement('style');
      style.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n');
      win.document.head.append(style);
    } catch {
      // A stylesheet from another origin cannot be read; skip it.
    }
  }
  return win;
}

export function App() {
  const [hostId, setHostId] = useState('godaddy');
  const [scenarioId, setScenarioId] = useState('fresh');
  const [view, setView] = useState<'intro' | 'steps' | 'live'>('intro');
  const [walk, setWalk] = useState<Plan | null>(null);
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState<{ action: Action; at: number }[]>([]);
  const [now, setNow] = useState(Date.now());
  const [floating, setFloating] = useState<Window | null>(null);

  const guide = GUIDES[hostId]!;
  const scenario = SCENARIOS[hostId]![scenarioId] ?? Object.values(SCENARIOS[hostId]!)[0]!;

  // What the simulated check sees: the changes saved long enough ago to have caught up.
  const seen = useMemo(
    () => saved
      .filter((s) => now - s.at >= CATCH_UP_MS)
      .reduce((cur, s) => applyAction(cur, s.action), scenario.current.map((r) => normalizeCurrent(r, scenario.domain))),
    [saved, now, scenario],
  );
  const states = compare(WEBSITE, seen);
  const allDone = states.every((s) => s.done);

  // The check runs on its own while the reader works.
  useEffect(() => {
    if (view !== 'steps') return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [view]);

  useEffect(() => {
    if (view === 'steps' && allDone) setView('live');
  }, [view, allDone]);

  useEffect(() => () => floating?.close(), [floating]);

  // The plan is made once, when the reader starts, and kept while they work.
  const start = () => {
    setWalk(plan({ domain: scenario.domain, desired: WEBSITE, current: scenario.current, guide, nameservers: scenario.nameservers, assetBase: '' }));
    setIndex(0);
    setSaved([]);
    setView('steps');
  };

  const reset = (h: string, s: string) => {
    setHostId(h);
    setScenarioId(s);
    setView('intro');
    setWalk(null);
    setSaved([]);
    floating?.close();
    setFloating(null);
  };

  const next = () => {
    if (!walk) return;
    const step = walk.steps[index]!;
    const following = walk.steps[index + 1];

    // Leaving an action's last step means the reader saved it at the host.
    if (step.actionId && following?.actionId !== step.actionId) {
      const action = walk.actions.find((a) => a.id === step.actionId)!;
      setSaved((s) => [...s, { action, at: Date.now() }]);
    }
    if (following) setIndex(index + 1);
  };

  const step = walk?.steps[index];
  const lastLooked = Math.round((now % CATCH_UP_MS) / 1000);

  const controls = step && walk && (
    <div className="nav">
      <button type="button" onClick={() => setIndex(Math.max(0, index - 1))} disabled={index === 0}>Back</button>
      {step.opens && <a className="button" href={step.opens} target="_blank" rel="noreferrer">Open {guide.name}</a>}
      <button type="button" className="primary" onClick={next}>{index === walk.steps.length - 1 ? "I've done this" : 'Next'}</button>
    </div>
  );

  return (
    <div className="page">
      <header className="example-bar">
        <strong>dns-walkthrough example</strong>
        <label>
          Domain kept at
          <select value={hostId} onChange={(e) => reset(e.target.value, Object.keys(SCENARIOS[e.target.value]!)[0]!)}>
            {Object.values(GUIDES).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </label>
        <label>
          What it has now
          <select value={scenarioId} onChange={(e) => reset(hostId, e.target.value)}>
            {Object.entries(SCENARIOS[hostId]!).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
          </select>
        </label>
        <span>The check is simulated: a saved change shows up after 15 seconds.</span>
      </header>

      <h1>Your domain</h1>

      {view === 'intro' && (
        <section className="card intro">
          <h2>Put your website on {scenario.domain}</h2>
          <p>{scenario.domain} is kept at {guide.name}. Your email keeps working: nothing about it changes.</p>
          <p className="tip">About 10 minutes. We'll show you each click, on {guide.name}'s own page.</p>
          <button type="button" className="primary" onClick={start}>Show me how</button>
        </section>
      )}

      {view === 'steps' && walk && step && (
        <div className="walk">
          <section className="card step">
            <StepBody step={step} index={index} total={walk.steps.length} />
            {step.picture && <StepPicture picture={step.picture} alt={`${guide.name}'s page, with the place to click highlighted`} />}
            {step.picture && <p className="meta">{guide.name}'s page, checked {step.picture.checked}. Yours may look a little different.</p>}
            {!step.picture && guide.status === 'text' && (
              <p className="meta">Pictures for {guide.name} are coming. <a href={guide.help.default} target="_blank" rel="noreferrer">{guide.name}'s own help page</a> shows these steps.</p>
            )}
            {controls}
          </section>

          <aside className="side">
            <section className="card sees">
              <h3>What we see</h3>
              <ul>
                {WEBSITE.map((d, i) => {
                  const s = states[i]!;
                  const pending = saved.some((x) => x.action.desiredId === d.id && now - x.at < CATCH_UP_MS);
                  const word = s.done ? 'Right' : pending ? 'Saved. The internet catches up within about an hour.' : s.state === 'missing' ? 'Not there yet' : 'Not right yet';
                  return (
                    <li key={d.id}>
                      <span className={`dot ${s.done ? 'ok' : pending ? 'wait' : ''}`} />
                      <span>{d.name === '@' ? scenario.domain : `${d.name}.${scenario.domain}`}<small>{word}</small></span>
                    </li>
                  );
                })}
              </ul>
              {!allDone && (
                <p className="checking"><span className="spin" /> Checking again on its own. Last looked {lastLooked} seconds ago.</p>
              )}
              <p className="tip">After you save at {guide.name}, it can take a few minutes to show here, sometimes an hour or more.</p>
            </section>

            <section className="card helpers">
              <button type="button" onClick={async () => setFloating(await openFloatingWindow())}>Keep these steps on top</button>
              <button type="button" onClick={() => alert('The product opens its own help here.')}>Ask for help</button>
            </section>

            {guide.notes.length > 0 && (
              <details className="card notes">
                <summary>Good to know at {guide.name}</summary>
                <ul>{guide.notes.map((n) => <li key={n}>{n}</li>)}</ul>
              </details>
            )}
          </aside>
        </div>
      )}

      {view === 'live' && (
        <section className="card intro">
          <h2>Your website is now at {scenario.domain}</h2>
          <p>Both settings are right, everywhere we looked.</p>
          <button type="button" onClick={() => reset(hostId, scenarioId)}>Start again</button>
        </section>
      )}

      {floating && step && walk && (
        <FloatingCard win={floating}>
          <StepBody step={step} index={index} total={walk.steps.length} compact />
          {controls}
        </FloatingCard>
      )}
    </div>
  );
}
