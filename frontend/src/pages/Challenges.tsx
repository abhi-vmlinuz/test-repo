import { useState, useEffect, useRef, useMemo } from 'react';
import type { CSSProperties } from 'react';
import axios from 'axios';
import { API, toast } from '../App';
import { useNavigate } from 'react-router-dom';
import Layout from '@/components/Layout';
import { LoadingScreen } from '@/components/Loading';
import { Card, CardContent } from '@/components/M3eCompat';
import { Input } from '@/components/M3eCompat';
import { M3eCard } from '@m3e/react/card';
import { M3eFilterChip, M3eFilterChipSet } from '@m3e/react/chips';
import { M3eBadge } from '@m3e/react/badge';
import { motion } from 'framer-motion';
import SymbolIcon from '@/components/Icon';

const iconMap: Record<string, string> = {
  'Globe': 'public',
  'Key': 'key',
  'Search': 'search',
  'Binary': 'data_object',
  'Lightbulb': 'lightbulb',
  'Shield': 'shield',
  'Lock': 'lock',
  'Code': 'code',
  'Database': 'database',
  'Server': 'dns',
  'Terminal': 'terminal',
  'Wifi': 'wifi',
  'Bug': 'bug_report',
  'Fingerprint': 'fingerprint'
};

/** Categories may store a Material Symbols name or a legacy lucide/emoji icon. */
const resolveCategoryIcon = (icon?: string) => {
  if (!icon) return 'public';
  if (/^[a-z0-9_]+$/.test(icon)) return icon;
  return iconMap[icon] || 'public';
};

const Challenges = ({ user, logout }) => {
  const [categories, setCategories] = useState([]);
  const [challenges, setChallenges] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [solvedChallenges, setSolvedChallenges] = useState(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'solved' | 'unsolved'>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'docker'>('all');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Debounce search for performance
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 150);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Keyboard shortcut: Press "/" to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      // Escape to clear and blur
      if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchQuery('');
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [categoriesRes, challengesRes, statsRes] = await Promise.all([
        axios.get(`${API}/categories`),
        axios.get(`${API}/challenges`),
        axios.get(`${API}/stats/me`)
      ]);

      setCategories(categoriesRes.data);
      setChallenges(challengesRes.data);

      // Extract solved challenge IDs from the initial list response
      const solvedIds = new Set(
        challengesRes.data
          .filter(c => c.is_solved)
          .map(c => c.id)
      );
      setSolvedChallenges(solvedIds);
    } catch (error) {
      toast.error('Failed to load challenges');
    } finally {
      setLoading(false);
    }
  };

  // Advanced filter: search across title, description, tags, author, category name, difficulty
  const filteredChallenges = useMemo(() => {
    const query = debouncedSearch.toLowerCase().trim();

    return challenges.filter(c => {
      const matchesCategory = selectedCategory === 'all' || c.category_id === selectedCategory;

      // Extended search across multiple fields
      let matchesSearch = true;
      if (query) {
        const category = categories.find(cat => cat.id === c.category_id);
        const categoryName = category?.name?.toLowerCase() || '';
        const tags = (c.tags || []).join(' ').toLowerCase();
        const author = (c.author || '').toLowerCase();
        const title = c.title.toLowerCase();
        const description = c.description.toLowerCase();
        const difficulty = c.difficulty?.toLowerCase() || '';

        // Search across all fields
        matchesSearch =
          title.includes(query) ||
          description.includes(query) ||
          tags.includes(query) ||
          author.includes(query) ||
          categoryName.includes(query) ||
          difficulty.includes(query);
      }

      const matchesStatus = statusFilter === 'all' ||
        (statusFilter === 'solved' && solvedChallenges.has(c.id)) ||
        (statusFilter === 'unsolved' && !solvedChallenges.has(c.id));

      const matchesDifficulty = difficultyFilter === 'all' || c.difficulty?.toLowerCase() === difficultyFilter;

      const matchesType = typeFilter === 'all' || (typeFilter === 'docker' && (c.docker_image || c.has_docker));

      return matchesCategory && matchesSearch && matchesStatus && matchesDifficulty && matchesType;
    });
  }, [challenges, categories, selectedCategory, debouncedSearch, statusFilter, difficultyFilter, typeFilter, solvedChallenges]);

  const handleShare = (e, challengeId, title) => {
    e.stopPropagation();
    const url = `${window.location.origin}/challenges/${challengeId}`;
    if (navigator.share) {
      navigator.share({
        title: `${title} - RLabZ CTF`,
        text: `Think you can solve this? Check out ${title} on RLabZ CTF!`,
        url: url
      }).catch(err => {
        // Fallback to copy if user cancels or error
        navigator.clipboard.writeText(url);
        toast.success("Link copied to clipboard!");
      });
    } else {
      navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard!");
    }
  };

  const badgeStyle = (bg: string, fg: string): CSSProperties => ({
    '--m3e-badge-container-color': bg,
    '--m3e-badge-color': fg,
  } as CSSProperties);

  // Difficulty as a dot + label (Linear/GitHub style) instead of a pastel pill.
  const difficultyColor = (difficulty: string) => {
    switch (difficulty) {
      case 'easy': return '#10b981';
      case 'medium': return '#f59e0b';
      case 'hard': return '#ef4444';
      default: return '#a1a1aa';
    }
  };

  // Card preview: markdown fences and syntax would look like garbage in one line.
  const plainPreview = (text: string) =>
    (text || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]*)`/g, '$1')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[#>*_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  // Tags: deduped, without the category name repeated, limited on the card.
  const cardTags = (challenge: any, category: any) => {
    const seen = new Set<string>([(category?.name || '').toLowerCase()]);
    return (challenge.tags || [])
      .map((t: string) => (t || '').trim().toLowerCase())
      .filter((t: string) => {
        if (!t || seen.has(t)) return false;
        seen.add(t);
        return true;
      });
  };

  if (loading) {
    return (
      <LoadingScreen label="Loading Challenges..." />
    );
  }

  return (
    <Layout user={user} logout={logout}>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="space-y-8"
      >
        {/* Header */}
        <div>
          <h1 className="text-4xl font-extrabold text-[var(--m3e-on-surface)] mb-2 tracking-tight">Challenge Library</h1>
          <p className="text-lg text-[var(--m3e-on-surface-variant)]">Master cybersecurity through hands-on labs and simulations.</p>
        </div>

        {/* Search Bar - Full Width */}
        <div className="relative w-full group">
          {/* Clickable Search Icon */}
          <button
            type="button"
            onClick={() => searchInputRef.current?.focus()}
            className="absolute left-5 top-1/2 -translate-y-1/2 p-1 rounded-lg hover:bg-[var(--app-surface-2)] transition-colors z-10"
            tabIndex={-1}
          >
            <SymbolIcon name="search" className="text-[20px] text-[var(--m3e-on-surface-variant)] group-focus-within:text-[var(--m3e-on-surface)] transition-colors" />
          </button>

          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search challenges, difficulty..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ color: '#18181b' }}
            className="w-full pl-14 pr-24 h-14 bg-[var(--m3e-surface)] border border-[var(--m3e-outline-variant)]/40 rounded-2xl text-lg focus:ring-2 focus:ring-[var(--m3e-primary)] focus:border-transparent shadow-sm focus:outline-none placeholder:text-[var(--m3e-on-surface-variant)]"
          />

          {/* Clear Button & Keyboard Hint */}
          <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-3">
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                className="p-1.5 rounded-lg hover:bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface-variant)] transition-colors"
                title="Clear search (Esc)"
              >
                <SymbolIcon name="close" className="text-[20px]" />
              </button>
            )}
            {!searchQuery && (
              <kbd className="hidden sm:inline-flex items-center px-2.5 py-1 text-xs font-mono text-[var(--m3e-on-surface-variant)] bg-[var(--app-surface-2)] border border-[var(--m3e-outline-variant)]/40 rounded-lg">
                /
              </kbd>
            )}
          </div>
        </div>

        {/* Category Filters */}
        <div className="overflow-x-auto pb-2 scrollbar-hide">
          <M3eFilterChipSet>
            <M3eFilterChip
              value="all"
              selected={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
            >
              All Modules
            </M3eFilterChip>

            {categories.map((cat) => {
              const iconName = resolveCategoryIcon(cat.icon);
              return (
                <M3eFilterChip
                  key={cat.id}
                  value={String(cat.id)}
                  selected={selectedCategory === cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                >
                  <SymbolIcon slot="icon" name={iconName} className="text-[16px]" />
                  {cat.name}
                </M3eFilterChip>
              );
            })}
          </M3eFilterChipSet>
        </div>

        {/* Status, Difficulty & Type Filters */}
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-wider">Status:</span>
            <M3eFilterChipSet>
              <M3eFilterChip selected={statusFilter === 'all'} onClick={() => setStatusFilter('all')}>All</M3eFilterChip>
              <M3eFilterChip selected={statusFilter === 'unsolved'} onClick={() => setStatusFilter('unsolved')}>
                <SymbolIcon slot="icon" name="pending" className="text-[14px]" /> Unsolved
              </M3eFilterChip>
              <M3eFilterChip selected={statusFilter === 'solved'} onClick={() => setStatusFilter('solved')}>
                <SymbolIcon slot="icon" name="check_circle" className="text-[14px]" /> Solved
              </M3eFilterChip>
            </M3eFilterChipSet>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-wider">Difficulty:</span>
            <M3eFilterChipSet>
              <M3eFilterChip selected={difficultyFilter === 'all'} onClick={() => setDifficultyFilter('all')}>All</M3eFilterChip>
              {([
                ['easy', 'Easy', '#3FA65B'],
                ['medium', 'Medium', '#D9A21B'],
                ['hard', 'Hard', '#D4483F'],
              ] as const).map(([value, label, color]) => (
                <M3eFilterChip key={value} selected={difficultyFilter === value} onClick={() => setDifficultyFilter(value)}>
                  <span slot="icon" className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                  {label}
                </M3eFilterChip>
              ))}
            </M3eFilterChipSet>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-wider">Type:</span>
            <M3eFilterChipSet>
              <M3eFilterChip selected={typeFilter === 'all'} onClick={() => setTypeFilter('all')}>All</M3eFilterChip>
              <M3eFilterChip selected={typeFilter === 'docker'} onClick={() => setTypeFilter('docker')}>
                <SymbolIcon slot="icon" name="deployed_code" className="text-[14px]" /> Docker
              </M3eFilterChip>
            </M3eFilterChipSet>
          </div>

          {/* Results count */}
          {(statusFilter !== 'all' || difficultyFilter !== 'all' || typeFilter !== 'all') && (
            <span className="text-xs text-[var(--m3e-on-surface-variant)]">
              {filteredChallenges.length} result{filteredChallenges.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Categories Header / Count */}
        <div className="flex items-center justify-between border-b border-[var(--m3e-outline-variant)]/30 pb-4">
          <h2 className="text-sm font-bold text-[var(--m3e-on-surface-variant)] uppercase tracking-wider">
            {selectedCategory === 'all' ? 'All Challenges' : categories.find(c => c.id === selectedCategory)?.name}
          </h2>
          <M3eBadge>
            {filteredChallenges.length} Lab{filteredChallenges.length !== 1 ? 's' : ''}
          </M3eBadge>
        </div>

        {/* Challenges Grid */}
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredChallenges.map((challenge, index) => {
            const category = categories.find(c => c.id === challenge.category_id);
            const iconName = resolveCategoryIcon(category?.icon);
            const isSolved = solvedChallenges.has(challenge.id);

            return (
              <motion.div
                key={challenge.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: index * 0.05 }}
              >
                <M3eCard
                  variant={isSolved ? 'filled' : 'outlined'}
                  onClick={() => navigate(`/challenges/${challenge.id}`)}
                  className="h-full cursor-pointer transition-all duration-300 group relative overflow-hidden"
                >
                  <div className="p-6 flex flex-col h-full">
                    {/* Card Header */}
                    <div className="flex items-start justify-between mb-5 relative group/header">
                      <div className={`w-12 h-12 rounded-xl flex items-center justify-center transition-colors ${isSolved ? 'bg-emerald-100 text-emerald-600' : 'bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)] group-hover:bg-[var(--m3e-inverse-surface)] group-hover:text-[var(--m3e-inverse-on-surface)]'}`}>
                        {isSolved ? <SymbolIcon name="check_circle" className="text-[24px]" /> : <SymbolIcon name={iconName} className="text-[24px]" />}
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Hover Share Button */}
                        <button
                          onClick={(e) => handleShare(e, challenge.id, challenge.title)}
                          className="opacity-0 group-hover/header:opacity-100 transition-opacity p-1.5 rounded-full hover:bg-[var(--app-surface-2)] text-[var(--m3e-on-surface-variant)] hover:text-[var(--m3e-on-surface)] z-10"
                          title="Share Challenge"
                        >
                          <SymbolIcon name="share" className="text-[16px]" />
                        </button>

                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--m3e-on-surface-variant)]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: difficultyColor(challenge.difficulty) }}
                          />
                          {challenge.difficulty
                            ? challenge.difficulty[0].toUpperCase() + challenge.difficulty.slice(1)
                            : 'Unknown'}
                        </span>
                      </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1">
                      <h3 className="text-lg font-bold text-[var(--m3e-on-surface)] mb-2 group-hover:text-blue-600 transition-colors line-clamp-1">
                        {challenge.title}
                      </h3>
                      <p className="text-[var(--m3e-on-surface-variant)] text-sm line-clamp-2 leading-relaxed mb-4">
                        {plainPreview(challenge.description)}
                      </p>
                    </div>

                    {/* Footer Info */}
                    <div className="flex items-center justify-between pt-4 border-t border-[var(--m3e-outline-variant)]/30 mt-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {cardTags(challenge, category).slice(0, 3).map((tag: string, i: number) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-md border border-[var(--m3e-outline-variant)]/40 bg-[var(--m3e-surface)] text-[11px] font-mono text-[var(--m3e-on-surface-variant)]"
                          >
                            #{tag}
                          </span>
                        ))}
                        {cardTags(challenge, category).length > 3 && (
                          <span className="text-[11px] text-[var(--m3e-on-surface-variant)] font-medium">
                            +{cardTags(challenge, category).length - 3}
                          </span>
                        )}
                      </div>

                      <div className="text-right">
                        <span className="block text-lg font-mono font-bold text-[var(--m3e-on-surface)]">{challenge.total_points || challenge.points}</span>
                        <span className="text-[10px] text-[var(--m3e-on-surface-variant)] uppercase tracking-wider font-semibold">Points</span>
                      </div>
                    </div>

                    {/* Docker Badge if applicable */}
                    {(challenge.docker_image || challenge.has_docker) && (
                      <div className="absolute top-4 right-1/2 translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <M3eBadge style={badgeStyle('#E3F0FF', '#0B4A8F')}>
                          <span className="flex items-center gap-1 font-bold">
                            <SymbolIcon name="deployed_code" className="text-[12px]" /> DOCKERIZED
                          </span>
                        </M3eBadge>
                      </div>
                    )}
                  </div>
                </M3eCard>
              </motion.div>
            );
          })}
        </div>

        {filteredChallenges.length === 0 && (
          <div className="text-center py-20 border-2 border-dashed border-[var(--m3e-outline-variant)]/30 rounded-2xl bg-[var(--app-surface-1)]/50">
            <div className="w-16 h-16 bg-[var(--m3e-surface)] rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm border border-[var(--m3e-outline-variant)]/30">
              <SymbolIcon name="search" className="text-[32px] text-[var(--m3e-on-surface-variant)]" />
            </div>
            <h3 className="text-lg font-semibold text-[var(--m3e-on-surface)]">No challenges found</h3>
            <p className="text-[var(--m3e-on-surface-variant)]">Try adjusting your filters or search query.</p>
            <button onClick={() => { setSearchQuery(''); setSelectedCategory('all'); }} className="mt-4 text-blue-600 font-medium hover:underline text-sm">Clear Filters</button>
          </div>
        )}
      </motion.div>
    </Layout >
  );
};

export default Challenges;
