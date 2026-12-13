import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { API, toast } from '@/App';
import { M3eButton } from '@m3e/react/button';
import { M3eDialog } from '@m3e/react/dialog';
import { M3eBadge } from '@m3e/react/badge';
import SymbolIcon from '@/components/Icon';

/**
 * Bulk team import from CSV.
 *
 * Format: two columns per row - team name, then a member (email is preferred,
 * a full name works too). An optional header row is detected and ignored.
 * Every row is matched against the existing teams and users before anything is
 * written; the dialog shows exactly what will happen, then imports row by row
 * through the regular admin endpoints (no bulk endpoint needed).
 */

type ParsedRow = {
  line: number;
  team: string;
  member: string;
};

type Match = ParsedRow & {
  status: 'ready' | 'new-team' | 'in-team' | 'no-user' | 'ambiguous' | 'full';
  detail: string;
  teamId?: string;
  userId?: string;
};

const HEADER_TEAM = ['team', 'team name', 'team_name', 'teams', 'group'];
const HEADER_MEMBER = ['member', 'member name', 'member_name', 'name', 'user', 'username', 'email', 'member email'];

// Small RFC4180-ish parser: handles quoted fields, escaped quotes, commas,
// CRLF and a trailing newline. Good enough for team rosters exported from a sheet.
const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += ch;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
};

const normalize = (s: string) => s.trim().toLowerCase();

const TeamCsvImport = ({ teams, onImported }: { teams: any[]; onImported: () => void }) => {
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [parseError, setParseError] = useState('');
  const [users, setUsers] = useState<any[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [result, setResult] = useState<{ ok: number; failed: number } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<any>(null);

  // The M3E dialog always leaves a 2px overflow on its content scroller, which
  // paints a scrollbar track even when everything fits. Hide the scrollbar in
  // the dialog's shadow root (scrolling still works when content is taller).
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      const root = dialogRef.current?.shadowRoot;
      if (!root || root.querySelector('style[data-csv-import]')) return;
      const style = document.createElement('style');
      style.setAttribute('data-csv-import', '1');
      style.textContent =
        'm3e-scroll-container{scrollbar-width:none}m3e-scroll-container::-webkit-scrollbar{display:none}';
      root.appendChild(style);
    }, 60);
    return () => clearTimeout(t);
  }, [open]);

  const openDialog = async () => {
    setOpen(true);
    setResult(null);
    if (users) return;
    try {
      const res = await axios.get(`${API}/admin/users`, { params: { limit: 500 } });
      setUsers(res.data || []);
    } catch {
      toast.error('Could not load the user list');
      setUsers([]);
    }
  };

  const matches: Match[] = useMemo(() => {
    if (!users) return [];
    const teamByName = new Map(teams.map((t: any) => [normalize(t.name), t]));
    const byEmail = new Map(users.filter(u => u.email).map(u => [normalize(u.email), u]));
    const byName = new Map<string, any[]>();
    users.forEach(u => {
      const key = normalize(u.name || '');
      if (!key) return;
      byName.set(key, [...(byName.get(key) || []), u]);
    });

    return rows.map(r => {
      const team = teamByName.get(normalize(r.team));
      const user = byEmail.get(normalize(r.member)) || (byName.get(normalize(r.member)) || [])[0];
      const nameMatches = byName.get(normalize(r.member)) || [];

      if (!user) return { ...r, status: 'no-user', detail: 'No user with this email or name' };
      if (!byEmail.has(normalize(r.member)) && nameMatches.length > 1)
        return { ...r, status: 'ambiguous', detail: `${nameMatches.length} users share this name - use the email` };
      if (team && user.teamId && String(user.teamId) === String(team.id))
        return { ...r, status: 'in-team', detail: 'Already in this team', teamId: team.id, userId: user.id };
      const fromTeam = user.teamId ? teams.find((t: any) => String(t.id) === String(user.teamId))?.name : null;
      const moveNote = fromTeam ? `Moves from ${fromTeam}` : 'Will be added';
      if (team) {
        const size = team.members?.length ?? 0;
        if (size >= (team.max_members ?? 4))
          return { ...r, status: 'full', detail: `Team is full (${size}/${team.max_members})`, teamId: team.id, userId: user.id };
        return { ...r, status: 'ready', detail: moveNote, teamId: team.id, userId: user.id };
      }
      return { ...r, status: 'new-team', detail: fromTeam ? `New team - moves from ${fromTeam}` : 'Team will be created', userId: user.id };
    });
  }, [rows, users, teams]);

  const readyCount = matches.filter(m => m.status === 'ready' || m.status === 'new-team').length;
  const newTeams = new Set(matches.filter(m => m.status === 'new-team').map(m => normalize(m.team))).size;
  const skipped = matches.filter(m => m.status === 'in-team').length;
  const problems = matches.filter(m => ['no-user', 'ambiguous', 'full'].includes(m.status)).length;

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    setParseError('');
    const text = await file.text();
    const table = parseCsv(text);
    if (table.length === 0) {
      setRows([]);
      setParseError('The file looks empty.');
      return;
    }

    let start = 0;
    const first = table[0].map(normalize);
    const hasHeader = first.some(c => HEADER_TEAM.includes(c)) && first.some(c => HEADER_MEMBER.includes(c));
    let teamCol = 0;
    let memberCol = 1;
    if (hasHeader) {
      start = 1;
      const t = first.findIndex(c => HEADER_TEAM.includes(c));
      const m = first.findIndex(c => HEADER_MEMBER.includes(c));
      if (t >= 0) teamCol = t;
      if (m >= 0) memberCol = m;
    }

    const parsed: ParsedRow[] = [];
    for (let i = start; i < table.length; i++) {
      const team = (table[i][teamCol] || '').trim();
      const member = (table[i][memberCol] || '').trim();
      if (!team && !member) continue;
      parsed.push({ line: i + 1, team, member });
    }
    if (parsed.length === 0) setParseError('No team/member rows found.');
    setRows(parsed);
  };

  const downloadTemplate = () => {
    const csv = 'team,member\nRed Team,alice@example.com\nRed Team,bob@example.com\nBlue Team,carol@example.com\n';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'teams-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const runImport = async () => {
    const todo = matches.filter(m => m.status === 'ready' || m.status === 'new-team');
    if (todo.length === 0) return;
    setImporting(true);
    setProgress({ done: 0, total: todo.length });
    let ok = 0;
    let failed = 0;
    const createdTeams = new Map<string, string>();

    // Same team name may repeat across rows - create it once, then reuse the id.
    teams.forEach((t: any) => createdTeams.set(normalize(t.name), t.id));

    for (const row of todo) {
      try {
        let teamId = row.teamId || createdTeams.get(normalize(row.team));
        if (!teamId) {
          const memberCount = matches.filter(m => normalize(m.team) === normalize(row.team) && m.userId).length;
          const res = await axios.post(`${API}/admin/teams`, {
            name: row.team.trim(),
            max_members: Math.max(4, memberCount),
          });
          teamId = res.data.id;
          createdTeams.set(normalize(row.team), teamId);
        }
        await axios.post(`${API}/admin/teams/${teamId}/members`, { user_id: row.userId });
        ok++;
      } catch {
        failed++;
      }
      setProgress(p => ({ ...p, done: p.done + 1 }));
    }

    setImporting(false);
    setResult({ ok, failed });
    if (ok) {
      toast.success(`Imported ${ok} member${ok === 1 ? '' : 's'}`);
      onImported();
    }
    if (failed) toast.error(`${failed} row${failed === 1 ? '' : 's'} failed`);
  };

  const statusTone = (status: Match['status']) => {
    switch (status) {
      case 'ready':
      case 'new-team':
        return { icon: 'check_circle', color: 'var(--m3e-primary)' };
      case 'in-team':
        return { icon: 'remove_circle', color: 'var(--m3e-on-surface-variant)' };
      default:
        return { icon: 'error', color: 'var(--m3e-error)' };
    }
  };

  return (
    <>
      <M3eButton variant="outlined" onClick={openDialog}>
        <span className="inline-flex items-center gap-2">
          <SymbolIcon name="upload_file" className="text-[16px]" />
          Import CSV
        </span>
      </M3eButton>

      <M3eDialog
        ref={dialogRef}
        open={open}
        onClosed={() => { setOpen(false); if (!importing) { setRows([]); setFileName(''); setParseError(''); } }}
        style={{
          '--m3e-dialog-min-width': 'min(720px, 94vw)',
          '--m3e-dialog-max-width': 'min(720px, 94vw)',
          '--m3e-dialog-max-height': 'none',
          '--m3e-dialog-container-color': '#F4F2F5',
          '--m3e-dialog-content-color': 'var(--m3e-on-surface)',
          '--m3e-dialog-header-container-color': 'transparent',
          '--m3e-dialog-shape': '28px',
        } as React.CSSProperties}
      >
        <span slot="header" className="text-xl font-bold text-[var(--m3e-on-surface)]">Import teams from CSV</span>
        <p className="-mt-1 mb-4 text-sm text-[var(--m3e-on-surface)]">
          Two columns per row: team name, then a member. Members are matched by email first, then by full name.
        </p>

        {/* File picker */}
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }}
        />
        <div
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files?.[0]); }}
          className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[var(--m3e-outline-variant)] bg-[var(--app-surface-1)] px-6 py-6 text-center transition-colors hover:bg-[var(--app-surface-2)]"
        >
          <SymbolIcon name="upload_file" className="text-[28px] text-[var(--m3e-on-surface)]" />
          <p className="text-sm font-semibold text-[var(--m3e-on-surface)]">
            {fileName || 'Drop a .csv here or click to browse'}
          </p>
          <p className="text-sm text-[var(--m3e-on-surface)]">
            team,member - e.g. <code className="font-mono font-semibold">Red Team,alice@example.com</code>
          </p>
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          <button onClick={downloadTemplate} className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--m3e-primary)] hover:underline">
            <SymbolIcon name="download" className="text-[14px]" />
            Download template
          </button>
          {rows.length > 0 && (
            <span className="text-xs text-[var(--m3e-on-surface-variant)]">{rows.length} row{rows.length === 1 ? '' : 's'} parsed</span>
          )}
        </div>

        {parseError && (
          <p className="mt-4 rounded-xl bg-[var(--m3e-error-container)] px-4 py-3 text-sm text-[var(--m3e-on-error-container)]">{parseError}</p>
        )}

        {/* Preview */}
        {matches.length > 0 && (
          <div className="mt-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <M3eBadge style={{ '--m3e-badge-container-color': 'var(--m3e-primary-container)', '--m3e-badge-color': 'var(--m3e-on-primary-container)' } as React.CSSProperties}>
                {readyCount} to import
              </M3eBadge>
              {newTeams > 0 && (
                <M3eBadge style={{ '--m3e-badge-container-color': 'var(--m3e-secondary-container)', '--m3e-badge-color': 'var(--m3e-on-secondary-container)' } as React.CSSProperties}>
                  {newTeams} new team{newTeams === 1 ? '' : 's'}
                </M3eBadge>
              )}
              {skipped > 0 && (
                <M3eBadge style={{ '--m3e-badge-container-color': 'var(--app-surface-2)', '--m3e-badge-color': 'var(--m3e-on-surface-variant)' } as React.CSSProperties}>
                  {skipped} already assigned
                </M3eBadge>
              )}
              {problems > 0 && (
                <M3eBadge style={{ '--m3e-badge-container-color': 'var(--m3e-error-container)', '--m3e-badge-color': 'var(--m3e-on-error-container)' } as React.CSSProperties}>
                  {problems} problem{problems === 1 ? '' : 's'}
                </M3eBadge>
              )}
            </div>

            <div className="max-h-64 overflow-y-auto rounded-2xl border border-[var(--m3e-outline-variant)]/40">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Line</th>
                    <th className="px-3 py-2 font-semibold">Team</th>
                    <th className="px-3 py-2 font-semibold">Member</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--m3e-outline-variant)]/20">
                  {matches.map((m, i) => {
                    const tone = statusTone(m.status);
                    return (
                      <tr key={i}>
                        <td className="px-3 py-2 font-mono text-[var(--m3e-on-surface-variant)]">{m.line}</td>
                        <td className="max-w-[160px] truncate px-3 py-2 font-medium text-[var(--m3e-on-surface)]">{m.team || '-'}</td>
                        <td className="max-w-[200px] truncate px-3 py-2 text-[var(--m3e-on-surface)]">{m.member || '-'}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1.5" style={{ color: tone.color }}>
                            <SymbolIcon name={tone.icon} className="text-[14px]" />
                            {m.detail}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {importing && progress.total > 0 && (
              <p className="mt-3 text-xs text-[var(--m3e-on-surface-variant)]">
                Importing {progress.done} / {progress.total}...
              </p>
            )}
            {result && (
              <p className="mt-3 text-xs text-[var(--m3e-on-surface-variant)]">
                Done - {result.ok} imported{result.failed ? `, ${result.failed} failed` : ''}.
              </p>
            )}
          </div>
        )}

        <div slot="actions" className="flex justify-end gap-2">
          <M3eButton variant="text" onClick={() => setOpen(false)} disabled={importing}>Close</M3eButton>
          <M3eButton variant="filled" onClick={runImport} disabled={importing || readyCount === 0}>
            <span className="inline-flex items-center gap-2">
              {importing ? <SymbolIcon name="progress_activity" className="animate-spin text-[16px]" /> : <SymbolIcon name="upload" className="text-[16px]" />}
              Import {readyCount || ''} member{readyCount === 1 ? '' : 's'}
            </span>
          </M3eButton>
        </div>
      </M3eDialog>
    </>
  );
};

export default TeamCsvImport;
