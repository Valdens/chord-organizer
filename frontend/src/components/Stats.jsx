import React, { useState, useEffect } from 'react';
import { Container, Typography, Paper, Box, CircularProgress, Grid } from '@mui/material';
import { collection, getDocs } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { db } from '../firebase';

export default function Stats() {
  const [data, setData] = useState({ genres: {}, total: 0, cleaned: 0, unparsed: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      const snapshot = await getDocs(collection(db, 'songs'));
      const stats = { genres: {}, total: 0, cleaned: 0, unparsed: 0 };
      
      snapshot.forEach(doc => {
        const d = doc.data();
        stats.total++;
        if (d.aiCleaned) stats.cleaned++;
        if (!d.parsedChords && d.externalUrl && !d.aiError) stats.unparsed++;
        
        const genre = d.genre || 'Unknown';
        stats.genres[genre] = (stats.genres[genre] || 0) + 1;
      });
      
      setData(stats);
      setLoading(false);
    };
    fetchStats();
  }, []);

  if (loading) return <Box display="flex" justifyContent="center" mt={10}><CircularProgress /></Box>;

  const sortedGenres = Object.entries(data.genres).sort((a, b) => b[1] - a[1]);
  const maxCount = Math.max(1, ...Object.values(data.genres));

  return (
    <Container maxWidth="md" sx={{ mt: 4, mb: 4 }}>
      <Typography variant="h4" fontWeight="bold" gutterBottom>Library Overview</Typography>
      
      <Grid container spacing={2} mb={4}>
        <Grid size={{ xs: 4 }}>
          <Paper sx={{ p: 2, textAlign: 'center', bgcolor: 'background.paper' }}>
            <Typography variant="h4" fontWeight="bold" color="primary">{data.total}</Typography>
            <Typography variant="caption" color="text.secondary">Total Songs</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 4 }}>
          <Paper sx={{ p: 2, textAlign: 'center', bgcolor: 'background.paper' }}>
            <Typography variant="h4" fontWeight="bold" sx={{ color: '#4ade80' }}>{data.cleaned}</Typography>
            <Typography variant="caption" color="text.secondary">AI Cleaned</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 4 }}>
          <Paper sx={{ p: 2, textAlign: 'center', bgcolor: 'background.paper' }}>
            <Typography variant="h4" fontWeight="bold" sx={{ color: '#fb923c' }}>{data.unparsed}</Typography>
            <Typography variant="caption" color="text.secondary">Need Import</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Typography variant="h6" color="textSecondary" gutterBottom>Songs by Genre</Typography>
      <Paper elevation={3} sx={{ p: 3 }}>
        {sortedGenres.map(([genre, count]) => (
          <Box key={genre} mb={2} component={Link} to={`/?q=${encodeURIComponent(genre)}`} sx={{ display: 'block', textDecoration: 'none', color: 'inherit', '&:hover': { opacity: 0.8 } }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.75 }}>
              <Typography variant="body2" fontWeight={600}>{genre}</Typography>
              <Typography variant="body2" fontWeight={700} color="primary.main">{count}</Typography>
            </Box>
            <Box sx={{ height: 8, bgcolor: 'rgba(255,255,255,0.07)', borderRadius: 99, overflow: 'hidden' }}>
              <Box sx={{ height: '100%', width: `${(count / maxCount) * 100}%`, background: 'linear-gradient(90deg, #34d399, #10b981)', borderRadius: 99 }} />
            </Box>
          </Box>
        ))}
      </Paper>
    </Container>
  );
}
