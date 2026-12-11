import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Container, Typography, List, ListItem, ListItemButton, ListItemText,
  IconButton, Paper, Chip, Tabs, Tab, Box, TextField, InputAdornment, Button, CircularProgress, MenuItem
} from '@mui/material';
import { useNavigate, useSearchParams } from 'react-router-dom';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import StopIcon from '@mui/icons-material/Stop';
import { collection, query, onSnapshot, orderBy, doc, updateDoc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import axios from 'axios';

const SCROLL_STORAGE_KEY = 'dashboard_scroll_y';
const LAST_URL_STORAGE_KEY = 'dashboard_last_url';

export default function Dashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const search = searchParams.get('q') || '';
  const rawTab = searchParams.get('tab');
  const tabParam = rawTab === null ? 3 : Number(rawTab);
  const tab = Number.isInteger(tabParam) && tabParam >= 0 && tabParam <= 3 ? tabParam : 3;
  const sortParam = searchParams.get('sort');
  const sortBy = ['title', 'artist', 'createdAt'].includes(sortParam) ? sortParam : 'artist';

  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isMigrating, setIsMigrating] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState('');
  const migratingRef = useRef(false);
  const restoredScrollRef = useRef(false);

  const updateQueryParam = (updates) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([key, value]) => {
      if (value === '' || value === null || value === undefined) {
        next.delete(key);
      } else {
        next.set(key, String(value));
      }
    });
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    const qs = searchParams.toString();
    sessionStorage.setItem(LAST_URL_STORAGE_KEY, qs ? `/?${qs}` : '/');
  }, [searchParams]);

  useEffect(() => {
    const sortField = sortBy === 'createdAt' ? 'createdAt' : sortBy;
    const sortOrder = sortBy === 'createdAt' ? 'desc' : 'asc';
    const q = query(collection(db, 'songs'), orderBy(sortField, sortOrder));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      setSongs(docs);
      setLoading(false);
    });
    return unsubscribe;
  }, [sortBy]);

  // Restore scroll position seamlessly when returning from SongViewer
  useEffect(() => {
    if (loading || restoredScrollRef.current) return;
    const savedY = sessionStorage.getItem(SCROLL_STORAGE_KEY);
    if (savedY !== null) {
      restoredScrollRef.current = true;
      sessionStorage.removeItem(SCROLL_STORAGE_KEY);
      const y = Number(savedY);
      if (!Number.isNaN(y) && y > 0) {
        requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'instant' }));
      }
    }
  }, [loading]);

  const handleOpenSong = (songId) => {
    sessionStorage.setItem(SCROLL_STORAGE_KEY, String(window.scrollY));
    navigate(`/song/${songId}`);
  };

  const handleToggleBanger = async (e, song) => {
    e.stopPropagation();
    try {
      await updateDoc(doc(db, 'songs', song.id), { banger: !song.banger });
    } catch (err) {
      console.error('Failed to toggle banger:', err);
    }
  };

  const toggleMigration = async () => {
    if (isMigrating) {
      setIsMigrating(false);
      migratingRef.current = false;
      setMigrationStatus('Migration stopped.');
      return;
    }

    setIsMigrating(true);
    migratingRef.current = true;

    const unparsed = songs.filter(s => !s.parsedChords && s.externalUrl && !s.aiError);

    if (unparsed.length === 0) {
      setMigrationStatus('All songs are already parsed!');
      setIsMigrating(false);
      migratingRef.current = false;
      return;
    }

    setMigrationStatus(`Starting migration for ${unparsed.length} songs...`);

    for (let i = 0; i < unparsed.length; i++) {
      if (!migratingRef.current) break;
      const song = unparsed[i];
      setMigrationStatus(`[${i + 1}/${unparsed.length}] Cleaning: ${song.title}`);

      try {
        await updateDoc(doc(db, 'songs', song.id), {
          aiProcessing: true,
          aiError: null
        });
        const token = auth.currentUser ? await auth.currentUser.getIdToken() : null;
        const res = await axios.post("https://chord-scraper-607266476164.us-central1.run.app/clean", { id: song.id }, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        if (!res.data.success) {
          console.warn("Clean failed for", song.title, res.data.error);
        }
      } catch (e) {
        console.error("Migration request failed for", song.title, e);
        await updateDoc(doc(db, 'songs', song.id), {
          aiProcessing: false,
          aiError: e.message || "Network Error during UI migration request"
        });
      }

      if (i < unparsed.length - 1 && migratingRef.current) {
        setMigrationStatus(`[${i + 1}/${unparsed.length}] Waiting 5s for container...`);
        await new Promise(r => setTimeout(r, 5000));
      }
    }

    if (migratingRef.current) {
      setIsMigrating(false);
      migratingRef.current = false;
      setMigrationStatus('Migration complete!');
    }
  };

  const tabCounts = useMemo(() => {
    let bangers = 0;
    let recorded = 0;
    let unrecorded = 0;
    for (const s of songs) {
      if (s.banger) bangers++;
      if (s.status === 'Recorded') recorded++;
      else unrecorded++;
    }
    return { bangers, recorded, unrecorded, all: songs.length };
  }, [songs]);

  const filteredSongs = useMemo(() => {
    const searchLower = search.trim().toLowerCase();
    return songs.filter(song => {
      const matchesSearch = !searchLower ||
        (song.title?.toLowerCase() || "").includes(searchLower) ||
        (song.artist?.toLowerCase() || "").includes(searchLower) ||
        (song.genre?.toLowerCase() || "").includes(searchLower);

      if (tab === 0) return matchesSearch && song.banger;
      if (tab === 1) return matchesSearch && song.status === 'Recorded';
      if (tab === 2) return matchesSearch && song.status !== 'Recorded';
      return matchesSearch;
    });
  }, [songs, search, tab]);

  const unparsedCount = songs.filter(s => !s.parsedChords && s.externalUrl && !s.aiError).length;
  const cleaningCount = songs.filter(s => s.aiProcessing === true).length;

  return (
    <Container maxWidth="md" sx={{ mt: 2, mb: 4 }}>

      {/* Background Migration Panel */}
      {unparsedCount > 0 && (
        <Paper elevation={1} sx={{ p: 2, mb: 3, bgcolor: 'background.paper', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', border: '1px solid rgba(255,255,255,0.08)' }}>
          <Box>
            <Typography variant="body1" fontWeight="bold">Background AI Importer</Typography>
            <Typography variant="body2" color="text.secondary">
              {unparsedCount} songs need chords imported and AI cleaned.
            </Typography>
            {migrationStatus && (
              <Typography variant="caption" color="primary" sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                {isMigrating && <CircularProgress size={12} />}
                {migrationStatus}
              </Typography>
            )}
          </Box>
          <Button
            variant={isMigrating ? "outlined" : "contained"}
            color={isMigrating ? "error" : "primary"}
            startIcon={isMigrating ? <StopIcon /> : <PlayArrowIcon />}
            onClick={toggleMigration}
          >
            {isMigrating ? 'Stop' : 'Start Auto-Sync'}
          </Button>
        </Paper>
      )}

      {/* Background AI Cleanup Panel */}
      {cleaningCount > 0 && (
        <Paper elevation={1} sx={{ p: 2, mb: 3, bgcolor: '#064e3b', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: '1px solid #059669' }}>
          <Box>
            <Box display="flex" alignItems="center" gap={1}>
              <CircularProgress size={14} sx={{ color: '#fff' }} />
              <Typography variant="body1" fontWeight="bold">AI Cleanup Active</Typography>
            </Box>
            <Typography variant="body2" sx={{ opacity: 0.9 }}>
              {cleaningCount} song{cleaningCount > 1 ? 's' : ''} in the high-fidelity cleanup queue.
            </Typography>
          </Box>
          <Chip label="Processing" sx={{ bgcolor: 'rgba(255,255,255,0.2)', color: '#fff', fontWeight: 'bold' }} />
        </Paper>
      )}

      {/* Search + Sort Bar */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2, flexWrap: { xs: 'wrap', sm: 'nowrap' } }}>
        <TextField
          fullWidth
          size="small"
          variant="outlined"
          placeholder="Search title, artist, genre..."
          value={search}
          onChange={(e) => updateQueryParam({ q: e.target.value })}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" />
              </InputAdornment>
            ),
            endAdornment: search ? (
              <InputAdornment position="end">
                <IconButton size="small" aria-label="Clear search" onClick={() => updateQueryParam({ q: '' })}>
                  <ClearIcon fontSize="small" />
                </IconButton>
              </InputAdornment>
            ) : null,
          }}
        />
        <TextField
          select
          size="small"
          value={sortBy}
          onChange={(e) => updateQueryParam({ sort: e.target.value === 'artist' ? '' : e.target.value })}
          sx={{ minWidth: { xs: '100%', sm: 155 } }}
        >
          <MenuItem value="artist">Sort: Artist</MenuItem>
          <MenuItem value="title">Sort: Title</MenuItem>
          <MenuItem value="createdAt">Sort: Newest</MenuItem>
        </TextField>
      </Box>

      {/* Category Tabs — 4-Pane Segmented Pill Bar */}
      <Paper
        elevation={0}
        sx={{
          mb: 2,
          p: 0.6,
          bgcolor: 'rgba(18, 22, 32, 0.85)',
          borderRadius: '14px',
          border: '1px solid rgba(255, 255, 255, 0.07)',
        }}
      >
        <Tabs
          value={tab}
          onChange={(e, v) => updateQueryParam({ tab: v === 3 ? '' : v })}
          variant="fullWidth"
          slotProps={{ indicator: { sx: { display: 'none' } } }}
          sx={{
            minHeight: { xs: 44, sm: 44 },
            '& .MuiTabs-indicator': { display: 'none' },
            '& .MuiTab-root': {
              minWidth: 0,
              px: { xs: 0.5, sm: 1.5 },
              py: { xs: 0.75, sm: 1 },
              minHeight: { xs: 44, sm: 44 },
              borderRadius: '10px',
              color: '#94a3b8',
              border: '1px solid transparent',
              transition: 'all 0.18s ease',
              '&:hover': {
                color: '#f8fafc',
                bgcolor: 'rgba(255, 255, 255, 0.04)',
              },
              '&.Mui-selected': {
                color: '#34d399',
                bgcolor: 'rgba(52, 211, 153, 0.13)',
                border: '1px solid rgba(52, 211, 153, 0.28)',
              },
            },
          }}
        >
          {[
            { name: 'Bangers', count: tabCounts.bangers },
            { name: 'Recorded', count: tabCounts.recorded },
            { name: 'Unrecorded', count: tabCounts.unrecorded },
            { name: 'All', count: tabCounts.all },
          ].map(({ name, count }) => (
            <Tab
              key={name}
              label={
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: { xs: 'column', sm: 'row' },
                    alignItems: 'center',
                    gap: { xs: 0.15, sm: 0.75 },
                    lineHeight: 1.15,
                  }}
                >
                  <Box component="span" sx={{ fontSize: { xs: '0.73rem', sm: '0.85rem' }, fontWeight: 700 }}>
                    {name}
                  </Box>
                  <Box component="span" sx={{ fontSize: { xs: '0.67rem', sm: '0.78rem' }, opacity: 0.72 }}>
                    {count}
                  </Box>
                </Box>
              }
            />
          ))}
        </Tabs>
      </Paper>

      {/* Results Count */}
      {!loading && (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', px: 1, mb: 1 }}>
          <Typography variant="caption" color="text.secondary">
            Showing {filteredSongs.length} of {songs.length} songs
          </Typography>
          {search && (
            <Button size="small" onClick={() => updateQueryParam({ q: '' })} sx={{ py: 0, minHeight: 0, fontSize: '0.75rem' }}>
              Clear filter
            </Button>
          )}
        </Box>
      )}

      {/* Song List */}
      <Paper
        elevation={0}
        sx={{
          overflow: 'hidden',
          bgcolor: 'rgba(18, 22, 32, 0.78)',
          borderRadius: '16px',
          border: '1px solid rgba(255, 255, 255, 0.07)',
        }}
      >
        {loading ? (
          <Box p={5} textAlign="center">
            <CircularProgress size={32} />
          </Box>
        ) : (
          <List sx={{ p: 0 }}>
            {filteredSongs.map((song, idx) => (
              <ListItem
                key={song.id}
                divider={idx < filteredSongs.length - 1}
                disablePadding
                sx={{ borderColor: 'rgba(255, 255, 255, 0.06)' }}
              >
                <ListItemButton
                  onClick={() => handleOpenSong(song.id)}
                  sx={{
                    py: 1.5,
                    px: { xs: 2, sm: 2.5 },
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    transition: 'background-color 0.15s ease',
                    '&:hover': { backgroundColor: 'rgba(52, 211, 153, 0.06)' },
                  }}
                >
                  <ListItemText
                    sx={{ minWidth: 0, flex: 1, m: 0 }}
                    primary={
                      <Typography variant="body1" fontWeight={700} noWrap sx={{ color: '#f8fafc', letterSpacing: '-0.01em' }}>
                        {song.title}
                      </Typography>
                    }
                    secondary={
                      <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, mt: 0.25, maxWidth: '100%' }}>
                        <Typography component="span" variant="body2" color="text.secondary" noWrap sx={{ fontSize: '0.82rem' }}>
                          {song.artist || 'Unknown Artist'}
                        </Typography>
                        {song.genre && (
                          <Box
                            component="span"
                            sx={{
                              px: 0.9,
                              py: 0.15,
                              borderRadius: '6px',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              bgcolor: 'rgba(255, 255, 255, 0.05)',
                              color: '#94a3b8',
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            {song.genre}
                          </Box>
                        )}
                      </Box>
                    }
                  />
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.5,
                      flexShrink: 0,
                    }}
                  >
                    <Chip
                      label={song.status || 'Unrecorded'}
                      size="small"
                      sx={{
                        display: { xs: 'none', sm: 'inline-flex' },
                        fontSize: '0.72rem',
                        height: 24,
                        mr: 0.5,
                        bgcolor: song.status === 'Recorded' ? 'rgba(52, 211, 153, 0.13)' : 'rgba(148, 163, 184, 0.08)',
                        color: song.status === 'Recorded' ? '#34d399' : '#94a3b8',
                        border: song.status === 'Recorded' ? '1px solid rgba(52, 211, 153, 0.25)' : '1px solid rgba(255, 255, 255, 0.08)',
                      }}
                    />
                    <IconButton
                      size="small"
                      onClick={(e) => handleToggleBanger(e, song)}
                      title={song.banger ? "Remove from Bangers" : "Mark as Banger"}
                      sx={{
                        width: 32,
                        height: 32,
                        p: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: song.banger ? '#facc15' : 'rgba(148, 163, 184, 0.45)',
                        transition: 'transform 0.15s ease, color 0.15s ease',
                        '&:hover': { transform: 'scale(1.15)', color: '#facc15' },
                      }}
                    >
                      {song.banger ? <StarIcon sx={{ fontSize: 19 }} /> : <StarBorderIcon sx={{ fontSize: 19 }} />}
                    </IconButton>
                    <Box
                      sx={{
                        width: 22,
                        height: 32,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'rgba(148, 163, 184, 0.4)',
                      }}
                    >
                      <ChevronRightIcon sx={{ fontSize: 19 }} />
                    </Box>
                  </Box>
                </ListItemButton>
              </ListItem>
            ))}
            {filteredSongs.length === 0 && (
              <Box p={5} textAlign="center">
                <Typography color="text.secondary" mb={1}>
                  No songs match your current view.
                </Typography>
                {search && (
                  <Button size="small" variant="outlined" onClick={() => updateQueryParam({ q: '' })}>
                    Reset Search
                  </Button>
                )}
              </Box>
            )}
          </List>
        )}
      </Paper>
    </Container>
  );
}
