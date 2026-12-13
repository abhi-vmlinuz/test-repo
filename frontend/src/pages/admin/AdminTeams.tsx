import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import axios from 'axios';
import { API, toast } from '@/App';
import { LoadingScreen, InlineLoading } from '@/components/Loading';
import { M3eCard } from '@m3e/react/card';
import { M3eButton } from '@m3e/react/button';
import { M3eBadge } from '@m3e/react/badge';
import { M3eDialog } from '@m3e/react/dialog';
import { M3eIconButton } from '@m3e/react/icon-button';
import SymbolIcon from '@/components/Icon';

const inputClass =
  'w-full rounded-xl border border-[var(--m3e-outline)] bg-[var(--m3e-surface-container-low)] px-3 py-2 text-sm text-[var(--m3e-on-surface)] focus:outline-none focus:ring-2 focus:ring-[var(--m3e-primary)]';

/**
 * Admin team management: create, rename, resize, delete teams, regenerate
 * codes, move members, and assign team-less users.
 */
const AdminTeams = () => {
  const [data, setData] = useState({ teams: [], unassigned_users: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createMax, setCreateMax] = useState(4);

  const [editTeam, setEditTeam] = useState(null);
  const [editName, setEditName] = useState('');
  const [editMax, setEditMax] = useState(4);

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignUser, setAssignUser] = useState('');
  const [assignTeam, setAssignTeam] = useState('');

  const load = async () => {
    try {
      const response = await axios.get(`${API}/admin/teams`);
      setData(response.data);
    } catch {
      toast.error('Could not load teams');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const run = async (action, successMessage = '') => {
    setBusy(true);
    try {
      await action();
      if (successMessage) toast.success(successMessage);
      await load();
      return true;
    } catch (err) {
      const detail = err?.response?.data?.detail;
      toast.error(typeof detail === 'string' ? detail : 'Something went wrong');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    const ok = await run(
      () => axios.post(`${API}/admin/teams`, { name: createName.trim(), max_members: Number(createMax) }),
      'Team created',
    );
    if (ok) {
      setCreateOpen(false);
      setCreateName('');
      setCreateMax(4);
    }
  };

  const handleEdit = async () => {
    if (!editTeam) return;
    const ok = await run(
      () => axios.put(`${API}/admin/teams/${editTeam.id}`, { name: editName.trim(), max_members: Number(editMax) }),
      'Team updated',
    );
    if (ok) setEditTeam(null);
  };

  const handleDelete = async (team) => {
    if (!window.confirm(`Delete "${team.name}"? Its ${team.members.length} member(s) become unassigned.`)) return;
    await run(() => axios.delete(`${API}/admin/teams/${team.id}`), 'Team deleted');
  };

  const handleRegenerate = (team) =>
    run(async () => {
      const response = await axios.post(`${API}/admin/teams/${team.id}/regenerate-code`);
      toast.info(`New code: ${response.data.code}`);
    });

  const handleRemoveMember = (team, member) =>
    run(() => axios.delete(`${API}/admin/teams/${team.id}/members/${member.id}`), `${member.name} unassigned`);

  const handleAssign = async () => {
    if (!assignUser || !assignTeam) return;
    const ok = await run(
      () => axios.post(`${API}/admin/teams/${assignTeam}/members`, { user_id: assignUser }),
      'Member assigned',
    );
    if (ok) {
      setAssignOpen(false);
      setAssignUser('');
      setAssignTeam('');
    }
  };

  const copyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success('Code copied');
    } catch {
      toast.error('Could not copy');
    }
  };

  if (loading) return <LoadingScreen label="Loading teams..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight">Teams</h1>
          <p className="text-sm text-muted-foreground">
            {data.teams.length} team{data.teams.length === 1 ? '' : 's'} · {data.unassigned_users.length} unassigned
          </p>
        </div>
        <div className="flex gap-2">
          <M3eButton variant="outlined" onClick={() => setAssignOpen(true)}>
            <SymbolIcon name="person_add" slot="icon" className="text-[16px]" />
            Assign user
          </M3eButton>
          <M3eButton variant="filled" onClick={() => setCreateOpen(true)}>
            <SymbolIcon name="add" slot="icon" className="text-[16px]" />
            New team
          </M3eButton>
        </div>
      </div>

      {data.teams.length === 0 ? (
        <M3eCard variant="outlined" className="p-10 text-center text-sm text-muted-foreground">
          No teams yet. Create the first one.
        </M3eCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.teams.map((team) => (
            <div key={team.id} className="overflow-hidden rounded-3xl border border-white/10 bg-[var(--m3e-inverse-surface)] text-[var(--m3e-inverse-on-surface)] shadow-lg">
              <div className="p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold">{team.name}</h2>
                  <div className="mt-1 flex items-center gap-2">
                    <SymbolIcon name="key" className="text-[14px] opacity-60" />
                    <span className="font-mono text-sm tracking-widest">{team.code}</span>
                    <M3eIconButton size="small" variant="standard" onClick={() => copyCode(team.code)} aria-label="Copy code">
                      <SymbolIcon name="content_copy" />
                    </M3eIconButton>
                  </div>
                </div>
                <M3eBadge
                  style={{
                    '--m3e-badge-container-color': team.members.length >= team.max_members
                      ? 'var(--m3e-error-container)'
                      : 'rgba(255,255,255,0.12)',
                    '--m3e-badge-color': team.members.length >= team.max_members
                      ? 'var(--m3e-on-error-container)'
                      : 'var(--m3e-inverse-on-surface)',
                  } as CSSProperties}
                >
                  {team.members.length}/{team.max_members}
                </M3eBadge>
              </div>

              <div className="mt-4 space-y-1.5">
                {team.members.length === 0 && <p className="text-xs opacity-60">No members yet.</p>}
                {team.members.map((member) => (
                  <div key={member.id} className="flex items-center justify-between gap-3 rounded-lg bg-[var(--m3e-surface)] px-4 py-2.5 text-sm text-[var(--m3e-on-surface)]">
                    <div className="min-w-0">
                      <span className="font-medium">{member.name}</span>
                      <span className="ml-2 truncate text-xs text-[var(--m3e-on-surface-variant)]">{member.email}</span>
                    </div>
                    <M3eIconButton
                      size="small"
                      variant="standard"
                      onClick={() => handleRemoveMember(team, member)}
                      aria-label="Remove from team"
                    >
                      <SymbolIcon name="person_remove" />
                    </M3eIconButton>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1">
                <M3eButton variant="text" size="small" onClick={() => { setEditTeam(team); setEditName(team.name); setEditMax(team.max_members); }}>
                  <SymbolIcon name="edit" slot="icon" className="text-[16px]" />
                  Edit
                </M3eButton>
                <M3eButton variant="text" size="small" onClick={() => handleRegenerate(team)} disabled={busy}>
                  <SymbolIcon name="refresh" slot="icon" className="text-[16px]" />
                  New code
                </M3eButton>
                <M3eButton variant="text" size="small" onClick={() => handleDelete(team)} disabled={busy}>
                  <SymbolIcon name="delete" slot="icon" className="text-[16px]" />
                  Delete
                </M3eButton>
              </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {data.unassigned_users.length > 0 && (
        <M3eCard variant="outlined" className="m3e-card-tonal">
          <div className="p-6">
          <h2 className="font-bold flex items-center gap-2 mb-4">
            <SymbolIcon name="group" className="text-[16px]" /> Unassigned users
          </h2>
          <div className="grid sm:grid-cols-2 gap-2">
            {data.unassigned_users.map((user) => (
              <div key={user.id} className="flex items-center justify-between gap-3 rounded-xl bg-[var(--app-surface-2)] px-4 py-2.5 text-sm transition-colors hover:bg-[var(--app-surface-1)]">
                <div className="min-w-0">
                  <div className="font-medium truncate">{user.name}</div>
                  <div className="text-xs text-muted-foreground truncate">{user.email}</div>
                </div>
                <M3eButton
                  variant="tonal"
                  size="small"
                  onClick={() => { setAssignUser(user.id); setAssignTeam(data.teams[0]?.id || ''); setAssignOpen(true); }}
                >
                  <SymbolIcon name="person_add" slot="icon" className="text-[16px]" />
                  Assign
                </M3eButton>
              </div>
            ))}
          </div>
          </div>
        </M3eCard>
      )}

      {/* Create team */}
      <M3eDialog open={createOpen} onClosed={() => setCreateOpen(false)}>
        <span slot="header">New team</span>
        <div className="space-y-3 min-w-[280px]">
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Team name</label>
          <input value={createName} onChange={(event) => setCreateName(event.target.value)} className={inputClass} autoFocus />
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Max members</label>
          <input type="number" min={1} max={20} value={createMax} onChange={(event) => setCreateMax(Number(event.target.value))} className={inputClass} />
        </div>
        <div slot="actions" className="flex justify-end gap-2">
          <M3eButton variant="text" onClick={() => setCreateOpen(false)}>Cancel</M3eButton>
          <M3eButton variant="filled" onClick={handleCreate} disabled={busy || !createName.trim()}>
            {busy ? <InlineLoading /> : 'Create'}
          </M3eButton>
        </div>
      </M3eDialog>

      {/* Edit team */}
      <M3eDialog open={!!editTeam} onClosed={() => setEditTeam(null)}>
        <span slot="header">Edit team</span>
        <div className="space-y-3 min-w-[280px]">
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Team name</label>
          <input value={editName} onChange={(event) => setEditName(event.target.value)} className={inputClass} />
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Max members</label>
          <input type="number" min={1} max={20} value={editMax} onChange={(event) => setEditMax(Number(event.target.value))} className={inputClass} />
        </div>
        <div slot="actions" className="flex justify-end gap-2">
          <M3eButton variant="text" onClick={() => setEditTeam(null)}>Cancel</M3eButton>
          <M3eButton variant="filled" onClick={handleEdit} disabled={busy}>Save</M3eButton>
        </div>
      </M3eDialog>

      {/* Assign member */}
      <M3eDialog open={assignOpen} onClosed={() => setAssignOpen(false)}>
        <span slot="header">Assign user to team</span>
        <div className="space-y-3 min-w-[300px]">
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">User</label>
          <select value={assignUser} onChange={(event) => setAssignUser(event.target.value)} className={inputClass}>
            <option value="">Select a user</option>
            {data.unassigned_users.map((user) => (
              <option key={user.id} value={user.id}>{user.name} ({user.email})</option>
            ))}
          </select>
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Team</label>
          <select value={assignTeam} onChange={(event) => setAssignTeam(event.target.value)} className={inputClass}>
            <option value="">Select a team</option>
            {data.teams.map((team) => (
              <option key={team.id} value={team.id}>{team.name} ({team.members.length}/{team.max_members})</option>
            ))}
          </select>
        </div>
        <div slot="actions" className="flex justify-end gap-2">
          <M3eButton variant="text" onClick={() => setAssignOpen(false)}>Cancel</M3eButton>
          <M3eButton variant="filled" onClick={handleAssign} disabled={busy || !assignUser || !assignTeam}>Assign</M3eButton>
        </div>
      </M3eDialog>
    </div>
  );
};

export default AdminTeams;
