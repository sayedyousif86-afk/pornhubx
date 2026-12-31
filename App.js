import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  ActivityIndicator, Alert, Animated, AppState, Dimensions, Image, KeyboardAvoidingView, Linking, Modal, Platform,
  PanResponder, Pressable, RefreshControl, SafeAreaView, ScrollView, Share, StatusBar,
  StyleSheet, Text, TextInput, TouchableOpacity, View,
} from 'react-native';

const SCREEN_W = Dimensions.get('window').width;
const SCREEN_H = Dimensions.get('window').height;
const SIDE_DRAWER_W = Math.min(320, Math.round(SCREEN_W * 0.86));
// Space so tab icons sit above browser chrome.
// Only iOS Safari / iOS in-app browsers need this. Android Chrome & native apps
// use the full window — applying 52px on Android web lifts the footer and leaves a gap.
const WEB_BROWSER_CHROME = (() => {
  if (Platform.OS !== 'web') return 0;
  try {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    // iPhone / iPad / iPod Safari or WebKit in-app browser
    if (/iPhone|iPad|iPod/i.test(ua)) return 52;
    // Android web (Chrome, Samsung Internet, etc.) → flush to bottom
    if (/Android/i.test(ua)) return 0;
    // Desktop web → no extra chrome gap
    return 0;
  } catch (_) {
    return 0;
  }
})();

// Android browser only: keep the website tab bar visible and anchored to the
// viewport. Native Android and iOS retain their existing scroll-hide behavior.
const IS_ANDROID_WEB = (() => {
  if (Platform.OS !== 'web') return false;
  try {
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    return /Android/i.test(ua);
  } catch (_) {
    return false;
  }
})();

import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { VideoView, useVideoPlayer } from 'expo-video';
import AuthScreen from './AuthScreen';
import { supabase } from './supabase';

const PURPLE = '#705CF6';
const X_BLUE = '#1D9BF0';
/** Canonical public site for share links & Open Graph / X cards */
const SHARE_ORIGIN = 'https://vaypee.com';

/** Android APK download — only shown on website (web browser)
 *  Files live at public/ root: public/vaype.apk, public/download-android.png
 */
const ANDROID_APK_URL = `${SHARE_ORIGIN}/vaype.apk`;
const ANDROID_DOWNLOAD_IMAGE = `${SHARE_ORIGIN}/download-android.png`;

/** Keep the browser address bar in sync (web only). Does not reload the page. */
function setWebPath(path) {
  if (typeof window === 'undefined' || !window.history?.pushState) return;
  try {
    const next = path && path !== '/' ? path : '/';
    if (window.location.pathname !== next) {
      window.history.pushState({ vaype: true }, '', next);
    }
  } catch (_) {}
}

/** Parse /post/:id, /@user, /daily/:id, /article/:id, /fund/:id, /c/:cid/post/:id */
function parseSharePath(raw) {
  if (!raw) return null;
  let path = String(raw).trim();
  try {
    if (/^https?:\/\//i.test(path)) {
      const u = new URL(path);
      path = u.pathname || '/';
    }
  } catch (_) {}
  path = path.split('?')[0].split('#')[0];
  if (!path.startsWith('/')) path = `/${path}`;

  // Main application sections (also used by browser refresh/back navigation).
  if (path === '/' || path === '/home' || path === '/home/') return { type: 'home' };
  if (path === '/explore' || path === '/explore/') return { type: 'explore' };
  if (path === '/notifications' || path === '/notifications/') return { type: 'notifications' };
  if (path === '/messages' || path === '/messages/') return { type: 'messages' };
  if (path === '/profile' || path === '/profile/') return { type: 'my_profile' };

  let m;
  m = path.match(/^\/post\/([^/]+)\/?$/i);
  if (m) return { type: 'post', id: decodeURIComponent(m[1]) };

  m = path.match(/^\/c\/([^/]+)\/post\/([^/]+)\/?$/i);
  if (m) return { type: 'community_post', communityId: decodeURIComponent(m[1]), id: decodeURIComponent(m[2]) };

  m = path.match(/^\/daily\/([^/]+)\/?$/i);
  if (m) return { type: 'daily', id: decodeURIComponent(m[1]) };

  m = path.match(/^\/article\/([^/]+)\/?$/i);
  if (m) return { type: 'article', id: decodeURIComponent(m[1]) };

  m = path.match(/^\/fund\/([^/]+)\/?$/i);
  if (m) return { type: 'fund', id: decodeURIComponent(m[1]) };

  m = path.match(/^\/@([a-z0-9_]{3,20})\/?$/i);
  if (m) return { type: 'profile', username: m[1].toLowerCase() };

  m = path.match(/^\/u\/([a-z0-9_]{3,20})\/?$/i);
  if (m) return { type: 'profile', username: m[1].toLowerCase() };

  m = path.match(/^\/c\/([^/]+)\/?$/i);
  if (m) return { type: 'community', id: decodeURIComponent(m[1]) };

  if (path === '/daily' || path === '/daily/') return { type: 'daily_feed' };
  if (path === '/long-reads' || path === '/articles') return { type: 'long_reads' };
  if (path === '/fund') return { type: 'fund_home' };
  if (path === '/communities') return { type: 'communities' };

  return null;
}



const DAILY_VAYPE_CATEGORIES = [
  'General', 'News', 'Politics', 'Crypto', 'Entertainment', 'Sports', 'Finance', 'Lifestyle',
  'Business', 'Technology', 'Gaming', 'Beauty', 'Education & Science', 'Travel', 'Food',
  'Health & Fitness', 'Automotive', 'Art & Design', 'Environment & Nature', 'Careers & Jobs',
];

// Community Explore categories (Phase 1) — same sliding-category idea as post Explore
const COMMUNITY_CATEGORIES = [
  'General', 'News', 'Politics', 'Sports', 'Entertainment', 'Technology', 'Finance', 'Crypto',
  'Business', 'Gaming', 'Beauty & Fashion', 'Education & Science', 'Lifestyle', 'Travel', 'Food',
  'Health & Fitness', 'Art & Design', 'Environment & Nature', 'Careers & Jobs', 'Music',
  'Celebrity', 'Movies & TV', 'Memes', 'Anime', 'More',
];

const COMMUNITY_PAGE = 20;

const DEMO_COMMUNITIES = [
  {
    id: 'c-vaype-general', name: 'VAYPE General', username: 'vaype', symbol: 'V', category: 'General',
    description: 'Open discussion for the whole VAYPE community.', member_count: 1280, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-general-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-general-logo/200/200',
    logo_bg: '#0F1419', created_at: '2025-01-01T00:00:00.000Z',
  },
  {
    id: 'c-tech-talk', name: 'Tech Talk', username: 'techtalk', symbol: '⚙', category: 'Technology',
    description: 'Gadgets, software and the future of tech.', member_count: 860, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-tech-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-tech-logo/200/200',
    logo_bg: '#1D9BF0', created_at: '2025-02-10T00:00:00.000Z',
  },
  {
    id: 'c-crypto-circle', name: 'Crypto Circle', username: 'cryptocircle', symbol: '₿', category: 'Crypto',
    description: 'Markets, chains and on-chain culture.', member_count: 740, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-crypto-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-crypto-logo/200/200',
    logo_bg: '#F7931A', created_at: '2025-03-05T00:00:00.000Z',
  },
  {
    id: 'c-sports-hub', name: 'Sports Hub', username: 'sportshub', symbol: '⚽', category: 'Sports',
    description: 'Scores, takes and live match talk.', member_count: 920, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-sports-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-sports-logo/200/200',
    logo_bg: '#16A34A', created_at: '2025-01-20T00:00:00.000Z',
  },
  {
    id: 'c-creative', name: 'Creative Studio', username: 'creativestudio', symbol: '✦', category: 'Art & Design',
    description: 'Share art, design and creative process.', member_count: 510, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-creative-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-creative-logo/200/200',
    logo_bg: '#7C3AED', created_at: '2025-04-12T00:00:00.000Z',
  },
  {
    id: 'c-finance', name: 'Finance Desk', username: 'financedesk', symbol: '$', category: 'Finance',
    description: 'Markets, investing and personal finance.', member_count: 640, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-finance-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-finance-logo/200/200',
    logo_bg: '#0F766E', created_at: '2025-02-28T00:00:00.000Z',
  },
  {
    id: 'c-newsroom', name: 'Newsroom', username: 'newsroom', symbol: 'N', category: 'News',
    description: 'Breaking news and daily briefings.', member_count: 1100, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-news-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-news-logo/200/200',
    logo_bg: '#DC2626', created_at: '2025-01-08T00:00:00.000Z',
  },
  {
    id: 'c-politics', name: 'Policy Desk', username: 'policydesk', symbol: 'P', category: 'Politics',
    description: 'Policy, elections and civic discussion.', member_count: 480, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-politics-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-politics-logo/200/200',
    logo_bg: '#1E3A8A', created_at: '2025-05-01T00:00:00.000Z',
  },
  {
    id: 'c-entertainment', name: 'Entertainment HQ', username: 'entertainhq', symbol: '★', category: 'Entertainment',
    description: 'Movies, music, celebs and pop culture.', member_count: 980, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-ent-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-ent-logo/200/200',
    logo_bg: '#DB2777', created_at: '2025-03-18T00:00:00.000Z',
  },
  {
    id: 'c-lifestyle', name: 'Lifestyle Lounge', username: 'lifestyle', symbol: 'L', category: 'Lifestyle',
    description: 'Health, travel, food and everyday living.', member_count: 720, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-life-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-life-logo/200/200',
    logo_bg: '#EA580C', created_at: '2025-04-22T00:00:00.000Z',
  },
  {
    id: 'c-business', name: 'Business Club', username: 'bizclub', symbol: 'B', category: 'Business',
    description: 'Startups, careers and company talk.', member_count: 690, privacy: 'public',
    cover_url: 'https://picsum.photos/seed/vaype-biz-cover/1200/400',
    logo_url: 'https://picsum.photos/seed/vaype-biz-logo/200/200',
    logo_bg: '#334155', created_at: '2025-02-14T00:00:00.000Z',
  },
];

const EXPLORE_CATEGORY_CARDS = [
  { id: 'Trending', label: 'Trending', image: 'https://picsum.photos/seed/vaypetrend/400/300' },
  { id: 'News', label: 'News', image: 'https://picsum.photos/seed/vaypenews/400/300' },
  { id: 'Politics', label: 'Politics', image: 'https://picsum.photos/seed/vaypepolitics/400/300' },
  { id: 'Crypto', label: 'Crypto', image: 'https://picsum.photos/seed/vaypecrypto/400/300' },
  { id: 'Entertainment', label: 'Entertainment', image: 'https://picsum.photos/seed/vaypeent/400/300' },
  { id: 'Sports', label: 'Sports', image: 'https://picsum.photos/seed/vaypesports/400/300' },
  { id: 'Finance', label: 'Finance', image: 'https://picsum.photos/seed/vaypefinance/400/300' },
  { id: 'Lifestyle', label: 'Lifestyle', image: 'https://picsum.photos/seed/vaypelife/400/300' },
  { id: 'Business', label: 'Business', image: 'https://picsum.photos/seed/vaypebiz/400/300' },
  { id: 'Technology', label: 'Technology', image: 'https://picsum.photos/seed/vaypetech/400/300' },
  { id: 'Gaming', label: 'Gaming', image: 'https://picsum.photos/seed/vaypegame/400/300' },
  { id: 'Beauty & Fashion', label: 'Beauty', image: 'https://picsum.photos/seed/vaypebeauty/400/300' },
  { id: 'Education & Science', label: 'Science', image: 'https://picsum.photos/seed/vaypescience/400/300' },
  { id: 'Travel', label: 'Travel', image: 'https://picsum.photos/seed/vaypetravel/400/300' },
  { id: 'Food', label: 'Food', image: 'https://picsum.photos/seed/vaypefood/400/300' },
  { id: 'Health & Fitness', label: 'Fitness', image: 'https://picsum.photos/seed/vaypefit/400/300' },
  { id: 'Automotive', label: 'Auto', image: 'https://picsum.photos/seed/vaypeauto/400/300' },
  { id: 'Art & Design', label: 'Art', image: 'https://picsum.photos/seed/vaypeart/400/300' },
  { id: 'Environment & Nature', label: 'Nature', image: 'https://picsum.photos/seed/vaypenature/400/300' },
  { id: 'Careers & Jobs', label: 'Careers', image: 'https://picsum.photos/seed/vaypejobs/400/300' },
  { id: 'Music', label: 'Music', image: 'https://picsum.photos/seed/vaypemusic/400/300' },
  { id: 'Celebrity', label: 'Celebrity', image: 'https://picsum.photos/seed/vaypeceleb/400/300' },
  { id: 'Movie & TV', label: 'Movie & TV', image: 'https://picsum.photos/seed/vaypemovie/400/300' },
  { id: 'Memes', label: 'Memes', image: 'https://picsum.photos/seed/vaypememes/400/300' },
  { id: 'Anime', label: 'Anime', image: 'https://picsum.photos/seed/vaypeanime/400/300' },
  { id: 'Dance', label: 'Dance', image: 'https://picsum.photos/seed/vaypedance/400/300' },
];

const EXPLORE_TOPIC_SEEDS = {
  Trending: ['VAYPE', '#DailyVAYPE', 'Breaking', 'Viral', 'Today'],
  News: ['Breaking News', 'World', 'Headlines', 'Update'],
  Politics: ['Election', 'Policy', 'Government', 'Debate'],
  Crypto: ['Bitcoin', 'Ethereum', '#BTC', '#ETH', 'Web3'],
  Entertainment: ['Celebrity', 'Awards', 'Concert', 'Show'],
  Sports: ['Football', 'NBA', 'Soccer', 'Championship'],
  Finance: ['Markets', 'Stocks', 'Investing', 'Economy'],
  Lifestyle: ['Wellness', 'Style', 'Culture', 'Living'],
  Business: ['Startup', 'Leadership', 'Growth', 'Deals'],
  Technology: ['AI', 'Software', 'Gadgets', 'Innovation'],
  Gaming: ['Esports', 'PlayStation', 'Xbox', 'PC Gaming'],
  'Beauty & Fashion': ['Makeup', 'Runway', 'Style', 'Skincare'],
  'Education & Science': ['Research', 'Space', 'Learning', 'Discovery'],
  Travel: ['Destinations', 'Adventure', 'Hotels', 'Flights'],
  Food: ['Recipes', 'Restaurants', 'Street Food', 'Chef'],
  'Health & Fitness': ['Workout', 'Nutrition', 'Mental Health', 'Gym'],
  Automotive: ['EV', 'Cars', 'Racing', 'Motors'],
  'Art & Design': ['Design', 'Illustration', 'Gallery', 'Creative'],
  'Environment & Nature': ['Climate', 'Wildlife', 'Ocean', 'Green'],
  'Careers & Jobs': ['Hiring', 'Remote', 'Career Tips', 'Jobs'],
  Music: ['New Music', 'K Pop', 'Hip Hop', 'Concert'],
  Celebrity: ['Red Carpet', 'Interview', 'Stars', 'Gossip'],
  'Movie & TV': ['Netflix', 'Cinema', 'Series', 'Trailer'],
  Memes: ['Funny', 'Viral Meme', 'LOL', 'Shitpost'],
  Anime: ['Manga', 'Otaku', 'Seasonal', 'Cosplay'],
  Dance: ['K Pop', 'BTS', 'Choreography', 'Strictly Come Dancing'],
};

const MAIN_CATEGORIES = DAILY_VAYPE_CATEGORIES.slice(0, 8);
const MORE_CATEGORIES = DAILY_VAYPE_CATEGORIES.slice(8);

function getUtcDay() {
  return new Date().toISOString().slice(0, 10);
}

const THEMES = {
  dark: {
    bg: '#080A10', surface: '#10131C', card: '#121620',
    text: '#F5F5FA', muted: '#858B9B', border: '#222735',
    input: '#171B26', accent: PURPLE, tab: '#0B0E15',
  },
  light: {
    bg: '#FFFFFF', surface: '#FFFFFF', card: '#FFFFFF',
    text: '#171923', muted: '#777D8B', border: '#E8E9EF',
    input: '#F4F5F8', accent: PURPLE, tab: '#FFFFFF',
  },
};

const Icon = ({ name, size = 22, color, C }) => (
  <Ionicons name={name} size={size} color={color || C.text} />
);

/** In-memory URI set so the same avatar/media is not re-prefetched every scroll */
const prefetchedImageUris = new Set();
function prefetchImageUri(uri) {
  if (!uri || typeof uri !== 'string') return;
  if (prefetchedImageUris.has(uri)) return;
  prefetchedImageUris.add(uri);
  try {
    if (typeof Image.prefetch === 'function') {
      Image.prefetch(uri).catch(() => {});
    }
  } catch (_) {}
}

/** Image with browser/native cache hints; reuses previously loaded URIs */
function CachedImage({ uri, style, resizeMode = 'cover', ...rest }) {
  if (!uri) return null;
  return (
    <Image
      source={{ uri, cache: 'force-cache' }}
      style={style}
      resizeMode={resizeMode}
      // Web: defer offscreen images
      {...(Platform.OS === 'web' ? { loading: 'lazy' } : {})}
      {...rest}
    />
  );
}

function Avatar({ name, size = 42, C, uri }) {
  if (uri) {
    prefetchImageUri(uri);
    return (
      <CachedImage
        uri={uri}
        style={{
          width: size, height: size, borderRadius: size / 2,
          borderWidth: 1, borderColor: C.border,
          backgroundColor: '#292342',
        }}
        resizeMode="cover"
      />
    );
  }

  const initials = (name || 'V').trim().split(' ').slice(0, 2)
    .map(part => part[0]).join('').toUpperCase();

  return (
    <View style={{
      width: size, height: size, borderRadius: size / 2,
      backgroundColor: '#292342', alignItems: 'center',
      justifyContent: 'center', borderWidth: 1, borderColor: C.border,
    }}>
      <Text style={{
        color: '#C9BEFF', fontWeight: '700', fontSize: size * 0.34,
      }}>{initials}</Text>
    </View>
  );
}

/** X-style verified badge for VAYPE Plus (teal) / Pro (blue) */
function VerifiedBadge({ plan, size = 18 }) {
  if (!plan || (plan !== 'plus' && plan !== 'pro')) return null;
  // 8-lobe scalloped seal: Plus = VAYPE purple #705CF6 | Pro = blue #1D9BF0
  const uri = plan === 'plus'
    ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAZGElEQVR4nO2dfZBcxXnun7c/zpmPXUk2GGGMIRgZsIivSa6dG6dSgVSshFQllKviwQqSLCNUxEGWCAq5OCSp0VZysZ0oUiQZ7CJCQkgiQhMqjnNvYhvnGlypmKq4buRroyBiII4pkLiAWe3Oxzmnu9/7R8/RjpYFzZmPndFqfoX+YHbPbJ/zvP12n+6nu4ERI0aMGDFixIgRI0aMGDFixIgRI0aMGFKYymUWDCaAaZDl4GZZBluOzjlrCs3MtGUL5NGj4EqFbOvPymUWR4/6e5n9s15TKrEEgOXLwRMT5Gb/bPly0JYtsETE/SxHrzgrAqBUYtkq7B0lzusA5+VzqOFivH66EEyHSxClChyhNyIwmColiBsrcGj5znKZBV7AknoDhSTGq9srVH+zMg8rQx4ATKUSRKVCdsPK6kW5IFznXPJTIPoQM59HRDGzfVEJfdyye05C7Nm6P/h2evXhEsun5qip7VIus7j6KOjGFiHvXBN/2MKtkyTeY1xyIZG8iJkDInoVzP8ihP7XRhztufdQ8UUfBKcHzbAxxAHAlD64O1ZHK4WgPw8DfZGxgLUWjg0IAkJoCAEQAcZYAPafieSDcVT/ys5D4yeAU6m57UBIm5S0Bm9aObU0CPM3MNtPAvLnlJJgBpwDnEvAcBCkIKWEkkAUJy86x7+7/UB4aPa9DBtDGgC+5l8SIscU7VYqXGmtgbVxAoJgBhH5sjODicAMBphEoAskBZCY5ASIv8TgQ9v25Z4GzhwIs4XfvLZxFYFWgulTWuml1gFxUmMQOwJhrnKA4aQMtJQKxkSHiMP1/xmhMayZYCgDoHwtq4knyNy+qrpnvFi4eapaNQAkkThjeZnZgZilCGSgNBITR8z8sOFk284D498HZoRevtzf/9Gj4NbA2LR66icV6c1EdJNWQRibBNbFFkxEROLMZXAMwI4Xi2qqWtu742BxXXpP3T2Z3jN0AZB2njatnr65EBT3NKJaAiKd9XsYzAA7gpS5IIfYRDEYB1sDYTap8CCsClQYNOIGGNYCJAiU/VkxJ7mwoGtxdd3OA2N7h7FjOFQBUC6z2LIFvHnN5OUkCkcAzjlnmi18pzBzGghhDvWoFkuSTzpnn2PghwBAwKVCyPdYtj+bDwtBI/LCE6jrvy2EcgA12NWu2bZ/8bNbtoA67ZT2AzXoArRy9CiIiNymVdU/KmhdrDdqhqgbAQD4ZloCjuuNqhNCBUqFv0CEX0i/mbn5z0SoN6qWiARByO7viMhaw/lcoVhr6D8iorWlEp+xCZlPhiYDlMssJibI3b5q8kol89+1zurm6FqPy8gMwDHASLtklP6HLmv83H8QIJZCJsbWP7Dj4OJj6b32+O90xNBEYzqSx1B3K6VDZsvoS4ASASQJpIia/0AKINkH8QGAmC0rpUOGuhuYuddhYEgK4t+T71w7faFx6gcEFJgt+iTIAGAmkmCgpoRZtnXf2PFhGRsYigxQLkMCQGJxfajDonPWLRzxAYDIOetCHRYTi+uBmXseNEMRAAB8e+i4xFhY0qcQwXc5HJeaHw1FH2AIHrVPhZtWTi2VWj8D0CJmwwsvDJiJFAF80ibJFX6YevDNwMAzQJoKSdMNgQ4XOWfswhMf8M2AsYEOF5GmG4DhaAYGHgAAHMAEh/WOeUFKn0IEOGbAYX3zFXfgzcBAH7d/HwbfvmbqKkm5I27m3X8BQyyETCw3rtmxf/zpcnmwI4ODzgDCvybTZ7TSAbMdeI3oN8zWaaUDtvSZZvs/UA0GVttuvZX1/fdTsmn11IpA5r+amBhEAw/IeYEZTqsAsa1fv/PA+GPpsxhEWeY9AMplFngcYuIJMresPL50sX7bd4loqbGJa2eqdSHAzE5JLZj5xGTy4w88cOjCE+VrWeE6uPluDuYpALzBA5gxbd6+pv4rSqidBLoiMdE5I34KMzutQsHgZ4wzm3bsz38NmDGdzpeBpI8B4EUvAWj11G3+zZNXkQ5vIyE3ggUSUz/nxE/xQZAXIAd2dhcn0X3b/mrR0+nPD5dYVtDfYOh5ADAzVW6EaBX999bxuDXmF5ndLYC7PtC5IIpr7G1UC198opmRQJ6V4JnZEYHCoEBx0ogB8VUi8YBU6pt/toem0t87XGJZOgzXa7t5zwJgtp9u46pXFmm5+DowPgqyK5QMLyYAcdKAg7N+jn5hI4Q3jiYxYK3/fx0AUvrPW2GwFRAy0DkwAGOjF8DyMRC+nNjJx3cdPP8kkN3geiZ6EgCtVqf/vqp6sZH6FoDWK6kuTt26xjbS6O3HnPvQIQRQqzLCHOHCdxHGFxOiBvDSCw5Tk4x8wZvM+LT63PQqMJOSOZG6j401LwC8W9nkgT89WHwB6N26gy6FaPHtr2lckRfiM475N7QKFqWig8iBSZwrr3iAF786zfhv1yr8ykcVlr5LQDbz3Y9fYXz7mwb/8KiBVP53eY6kzgwHYgdmkQZDYuKTgujRunOfu3d/7plerDvoxu92aiJj8yfq6wXprUrKxVESwbGxXvSFX9NnIyQwNcn42NoAv/zRGccdz5reOnrE4v6tsb/mTYJg5lpmEDtBSoY6hLF20nFy57aH8rubv9HxpFKHAjGVy6DGSxg39WSr0np9nERwzhoi9MtZM/RICZycZPzSr2l8/BZ9qp0XLbmPGXAWkAr41tcM/uovExSKb+wTzA0zM6wQUgU6hEmS3Sqv78y9E1MTE956lrXMHaXlwyWIiQlyUbVeyeX0+kZUM85ZJiJ1zoqvgJOvM667fkZ8otPFB5qfNTuBP79C4eKfIERRu0+NiIiUc5YbUc3kcnp9VK1XJibIHS51pmXmi0olljdWyG68aWpDLpdfMV2rJU1v3TkpPODFn54Erny/xMdu1mA38+o3F0QA2AfHsvdJJDGQ5WWYPGq6VktyufyKjTdNbbixQjYdRMpCpgAol1lUKnCb10xeoVX42SiOHNFwWcvnG6mA6ZPAsuUCt30mQBDAW4zbrA7nX0Dgt+oAvAVEUFEcOa3Cz25eM3lFpQLn9ypon6wZQADEluVtodbjC8+7lw0pm+K/T2DD3QHyRTpV+9tleqobD0TqNdTjluVtncwuZg0ABwDM+KCx4HRh5LmIlECtCiy7qil+gXy73+YTTUV/9mkHKVPDYHaIQMaCmfHB5keZBogyCOhfNe4ovf52DoNjQqjznUsWoHfvzAgJRA2gOEa467Mh3v4OL/7sDt+bYa0PoGPfc9j1PyIEwVu/Br41zEJocs68QlF85fbKkteyvBa2nQHS2TwOw2u0yp9vbXJOpn8hgbgBFIqET/9BkFl857z4r7/G2P/FuAdPkMjaxGmVP5/D8BpgRqt2aLsDt3y5T1JM9JJzSV0IkfPLoM+dIBDC1/xCkbDxDwO8+zKRWXwhgB897/Clz8c4OcnQwRsniLLBLIQg55I6E70EzGjVDpmbgI2rXlkkUfihkGrJudQEkACsAXJ5X/PffZmAs2h7CWkq/mv/j/H5348wPcXI5dodAHormk2ANa9b1C71k0Z9aAKaf4xUfF7C4JeF7+0MfGnTfEDka2kcAevv8OLbDsSv1xh7/iL2k0H5XogPAGBBAgx+WcXnJVlNtVmGH7hUgtheoTqYn5JSMobA1txv0hm7Rh1Y++kA773a13zZpvjcIv6998T4wdMOhaLvCPYIJ6VkMD+1vUJ13/63PyTc0fAhCbWXGcQ8XGvde81s8X/2Opkp7TP7pqNebYr/bw5ji3oqPpjZ75kk1N5Ors8koJ96ZKLo5W/Ecf1ZrXLUbRdmqCGf9lPxs6R9ZgAMxDFw3+di/OBoU/ye7hLETqscxXH9WYpe/gbA5DVqn4w1mLhchtxeuaTO4ANKSWJemM2AlH5y58Zb9Cnx2077PFP7/3pvgmPfsxhb3GvxvWdAKUkMPrC9ckndLzXLNiPYQQ+eBUBu4ydevzzgwlOWbdDsCy6YtwEpgcnXGStu0Lhxnc6c9rk50fPIAwn+8X8mWLSYepr20z8FECTJOKba1bseWvJsqk2WL+mgDSdXKrHc9dCSZxMbPRIGOWLuUX92CBBN8T/y6158zjC8m6b9VPxv/F2C8f6ID2bnwiBHiY0e2fXQkmf9TGB2n2BHnTg/0MBE5O4xJomIZHOCs3PSeXIh/AMXov0Bll4hm26ej/x6i6Ejw8xeGiyH93jxFy8huP5sCsdEkvyzd/cATFkGf1rp6BFPTJArlSB2HFx8LDHRI7kgJ7rJAkIAxgDTk4xaFYjq3lNXnfL3NB/G8TczdLQrftpBfOJrBl//Wy9+P2o+4Gt/LsiJxESP7Di4+FipadDp5Ls6nsufyQIn70lM8nEipf3mW9n6AkIA1Spw/jsIP/2rCpdfJZAvEH78qsMz33f4P09axA0g7Mmo2dxkNXTMJu0gPvm4xeEHEizqo/gAmEhR0oPaD3TZcUutybffVH0wlyusbURVS9T+/np+gAR4/3+VuOm3NBa/7Y3Fef4Zh/33xXj5OPsg6PGDPWXoeJ/Aht9vzulnGOBOO4hPPm6x7wsxcvmZ8YN+wOxsLizKRqO2b8fDxU92aw/vKrmmWQDSft6YJCaSbX9fKv57rxb47bsCLH6brzV+B27/z1rgsisENvxBiOKY99X3YvvGU2Xo0tAx3+IDAJEUxiQxpP18t7Uf6DIAvBMVEI3x/zA2fklK3dbAEJEXN18AVn8qAAinhldFSwdQSv/5ee/wEzCFIiHuURAICTRqLeJnNHSkbf6/P+XmTXyAnZSajI1fEo3x/wBmNOiULrtXxOUyaHuF6sT0vPTKnLFARH5a9b3LBd5xoa91byZq6qB992UCG//Q19Jug0BI39Fc/HbCb981I37b07rNYP3R8w67t8cIQh84/RUfAMBSSBDT89srVC+X0fUmU73oXze/g440a8CZC0SAtYxLL5cAn/nBCeEfei+C4JShY8yLXxzPLr5oir/rT2JUpxlKzc+AePNMAgB0pPlR1/r17AWLhZ3K6gxQGTaBF7L7IBDCi5/vxtDRIn69yn19O5kLIv+se/V9vQgAf/ssP9R8dz5zGDAgBOHFH7lMAy3dBIEQgElmiW+zu3leeoGx608i1KuMoA9vJW8FEcg5ACw/lBar2+/sOgC2bAHfeitrBl/qfB48o5zMQBACzzzl0Kj5NqPd9rOTIEg7nY6BDXd3Z+jYtyvG9En05ZW0DcixA4MvvfVW1lu2dG/I6SoAymUWREC+Hi3TUi8zJuJ2+tHMfp38qy8zvvywObU4sh9BkPbMowaw6lMBLr08m6GjVfx774nxw2d7bujIAAljItZSL8vXo2VEzT2XuqCri/2258Sw9i6ltM4yHOwsUCj6BZL/8NeJT8U9DoI3GDquzW7oOM3N828OxbFBiZ+WyTmltIa1dwHE3W4933EApMvEbl81eaVSeqVfJpZt+obZjwU8+lCCRx5ITr1KdR0ELaWIGt0ZOvrp5ukEIiGiOHJK6ZW3r5q8spPlYK10fGFa+5nF3Vrp0G/wnD0anQOWnEf4xt/5IOhJcxABSgHVaWDNbd0ZOg490DR09NzN0zHEbNg/c3F3t1mgowBorf1ahR9vxI3Mtb8Va4DFS3oXBIUx4JUTjBU3KHz4F1U2E+csQ8eTj1s/TD0c4gPwWaARN5xW4ce7zQIdXdRa+3t1vIu1vQuC3/q9EDf8psbHPqkzDe/OZegYhrQ/BzPH0HSZBYbOEpbasVpNGVmmZrPM5M0m7SCm4vdzTr8HDMYSVi77a4TVa3SgQ2Zn0UM/YLeZIO35Zx2ds8aL/7W/Mfj6l5NTs5NDDDE7qwMdCqvXADPaZPqSbL/uV53cUfpRjoPzv6dU8B5j23v3z0q3mSALrYaO/V+MEebOFrM7OyVDMiZ+juJX3r+98u6G/7xPC0PSVSccXvCRIMhfnphGX8QHus8E7eJaxN/3hdjv8HHWLHgjkZgGB0H+cg4v+Ei6eivLN3QkHjtzM5F3hXZyfbv0OwgGYejoNUTkiMDszM0dXd/+r6bpHzkX1I5oFV5hbJShj905/WgO0rT/f79jcd9nY+SL/mGcTeJ72CkZisREz4i4cM32CjI1A5lXBpngVU2gC9qd+OkFvc4ErYaOA19MEObOvprfAjl2INAFJnhVZzWItB0A3n0CCDH2LilV+u4/b/QqCGYbOurV+TN09Atmy1KqUIixdwEzWrVD2wGQDjQQ8zuF0Hnn5n93kG6DYC5DRzDPho7eQ+ScYyF0npjfCWQ7m7jtAEhXnVIUHUlM/RUp9fy44GbRaRAMg6GjPzBLqUVi6q9QFB0BZrRqh0wbRJTLLLZXlrzm2B2TQg9sg4i5gsC5Nw8C5wBBfmZvwIaOfuCk0OzYHdteWfKanxPo3wYRAgCI8B0lQW0ZQPvEqSD4SoLK3gRS4tRGzGlGYJ45qMEYv05/sIaO3sMMVhJEhO80P+rrOIADmCTZ+6IkmRJCDqQZSLEWWLSE8M2/nzGVCDnzikjU3NBxmrF3V4x/P2oHbujoLcxCSBElyZQkex86OI00cycuXYq08aapDcX82BfqjVpCRBn8vb2HyM/9/5cPCvz8CoVLLhMIc37r9ueOOfzv/2XwwvMOxUV9W607EJg5yecKulqf/vSuh8fv7WSZWEe9+MPNHcN/Z1Xt68VCfsV0rWYAyEHuGJ4uNWMGxhcDShEaDb/COAhogXT4POx3l7ZjhYKq1uqP/cXBwi+nmmT9rgV1YERqSbFmxtGT9g3O0kGeWfT+wIiFeWQMna3DunPTzyNjuhjHJwaYSiWW2x7K76478zPGJnuJ6GQuKEolQ2J2jsFm3jeSWgA1nhnNZ+eckiHlgqIkopPGJnvrzvzMtofyu/22MJ2LD/RoLH90bFyvOOuOjZthdHBkd5zVB0e2Mjo6NhsL5ujYNzI6PPpMLMjDo+dmdHz8bM6B4+PnplxmgcchJp4gc8vK40sX67d9l4iWGpucM0HAzE5JLZj5xGTy4w88cOjCE+VrWeE6uF617e0ysN74rbeyvv9+SjatnloRyPxXExPjXDlfmBlOqwCxrV+/88D4Y+mzGERZBvbA77+fknKZ1c4D44/FSf1ALsyL5hqDBY3f5i0v4qR+YOeB8cfKZVaDEh8YYAA08dvPS/5cknGbubMVIikSk8Qk+XOdzN71moE+8IkJcuUyaMf+8aetjY9oHRLACzgLsNU6JGvjIzv2jz9dLoPmu82fzTDUOO9gEdgtiM76Idy3ghkQRIDAbnRwymc/GIIhWT+WvWnl1FKp9TMALfJ7DSy04WJmIkUAn7RJcsXOQ+Mnuh3H7wUDj8DUa7jz0PgJZ5N/0joAFuZhVE7rAM4m/7Tz0PiJrN69fjEEAQAgLYegykKaxm2FuZluBVWaHw3Fsx+SNOtT4Z1rpy80Tv2AgAKzxcJpBpiJJBioKWGWbd03dnwY0j8wJFHoV7Wy3Lpv7Lhz9tFAh8R8Nq/VOR1mdoEOyTn76NZ9Y8ebx7sMXHxgaAJg5rxbgunZMTRzwwyw9WaL5j+w8a+ffWl8Zo53gbkHyHa2b78ZqhSbmhw2raruK+QKn6g3aoaIOj7V5HSYmdkJoaRW4Wmri1PPYGIiOGesn5PoTfPDzCafK6hao/bQzoPFtb0ycvSKockAgK8ZzEySkj+Ok6QqperBml1m9ktCKZ8rSsc2Nib6VhTVHqw3ahP1Rm0iimoPGhN9y7GN87miBATxqSUm3f1tKRXFSVKVlPwxc/cHPPSaocoAQEsWWD19cyEo7mlEtQQdrDtgX68dQcpckENsohiMg4aTbTsPjH9/rms2rZ76SUV6MwirAhUGjbgBhrUACeokIzAnubCga3F13c4DY3uHrfYDQxgAAFC+ltXEE2RuX1XdM14s3DxVrTbXHYg2NqJmB2KWIpCB0khMHDHzw63Cp/a15cv9/R89Cm61WaWBQEQ3aRWEsUlgXWzBRO1MWTM7BmDHi0U1Va3t3XGwuC69p+6eTO8ZygBIDSSXhMgxRbuVCldaa2BtnIDgD0tubkvfPETBL1NkEoEukBRAYpITIP4Sgw9t25d7Gjizn262r3Hz2sZVBFoJpk9ppZdaB8RJjUHsCIS5ygGGkzLQUioYEx0iDtf/Z4TGfBk8sjKkAQC0viffsTpaKQT9eRjoi4wFrLVwbEAQEEL7wyab7mPA/jORfDCO6l/xw63ZjZSzA2HTyqmlQZi/gdl+EpA/l7p1/eFWCRgOghSklFASiOLkRef4d7cfCA/NvpdhY4gDAEgzQaVCdsPK6kW5IFznXPJTIPoQM59HRDGzfVEJfdyye05C7Nm6P/h2evXhEsununDQlsssrj4KavU03rkm/rCFWydJvMe45EIieREzB0T0Kpj/RQj9r4042nPvoeKLvs0fzpqfMuQB4JndebqjxHkd4Lx8DjVcjNdPF5jpcAmiVIGjHj14BlOlBHHjLDHLZRZ4AUvqDRSSGK9ur1D9zco8rJwVAQB4u/mWLZBHj4JnP9g0ZQMzptN+kZo252pSmk0NbdkC22v79ojTYCqXWTCY0u3rBlUObpZlsOUYMWLEiBEjRowYMWLEiBEjRowYMWLEiLfi/wPy0zrWK7WctgAAAABJRU5ErkJggg=='
    : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAIAAAACACAYAAADDPmHLAAAZNklEQVR4nO2de5Bc1X3nv79z7u3bj+l5CL0YRqgMRJCCGNjYXttkbbEbJWSdeFPloJXzWFvyiJcXO2VcxkttasSm4tgp22UvMUYwSE5sYhjCVh5OLRsci8KYuOJkeRhqERXAQqP3oHn09PPec777x73dGo1effsx3Rr1p2qqND26fe8939/9nXPP+Z5zgB49evTo0aNHjx49evTo0aNHjx49evToTkjBGBVIASgdvBA5+Vp6tA9SPriHDiaoT/nbGBUmqE/7t1ZTPc8Y1en+9sE9dHrB0GoWCTsywdQl3+bIyARXgIuEIAUT1C0V4UzfSaqRCa6IriV1tmvuVro8UimYgMJmMevuOzbMbGabBP71gHo3YC8CVIU2OCgJ7zCMeUNR79o3mv7H2uET1HgFxL1iGzr9GBWuhmCzmOpH68cL77NitkHry1gprxXlDAM2Aai3AfsTOu7zksvv2n/nqoOYoMZmWEDYfFm0hy4OAEq14EZ257Yocb6ikslhBhb0y6AJABGIk4AoDSgNVkogzHOi9LdKldm/Obp97REA8QNhkfCrHzq8JpkY+DCt+bhAv18SScAa0BowqAAkRDsQ14M4CrZUOmgZ3DW5Nfvo4nvpNrozAEjB41BrSkgmgvy4SqS2sFKCNRVfCAWRsPFHAAKCIMJflCT7RBwHtlw8AvABBfPovq39rwI4dyAsEn797rmrLPQWQG5TXmoNgwAszROgBQQQCAgJS1EIkhRYpROuJJKwleKjFSczeiSJEm6GhXRfEHRnAIzRwb0SrNt5fJdeMbTVTE8HADREnft6SQuS4ia0eBnYcr4Mkb+gsV+dHM2+HH1/KPSq6P6PgQsDY2Q8d41o9RmQv628jMdyHvQrBiICkVMbf6dcgyUAo4eGHHN8evf+W1dsq95T44XSHrovACaosVnMyAPTW3V2cJctzPiAuLG/hyRIC6W1SvfDlvMViDxCU/rq5OhFL5/ukJHxt68RnfwMyN9RXiZhC3OANQYiUdaJfRG+Sg+6JjezbfK2od3Ve4v/Pe2juwJgjAo7wJHx2ctFuy8ASCKoNFj4VaJAEK1Vph9mfqYijvtjmuANAfcBACHrRTuXMfDfq/sGEzY/BzASHk2cmySchAVQovGvmxwdeB07IA03StuA0+kLOImrIRCxaufbfyCZgYydnw7qSvtnRQQiGrC0uWkrWifETX5AefoDqCZzC9AawBrY3LSBEhW2LJtERBCUqfqGMswd/wOIfAwTp+k/6CDdkwFIBRE7PD57pdbOizCBG713t/gaSTBqkDFqk4mEDU9Bc0/8GU4IEUI7vjHBtQdHB/ZW77XF52mI7onGx0OhHdp7lJf2YEzYxm851YwAByLhT/hv3QbxAUBgDJWX9hzaewDU7rUb6I4LIQUiXL97fq019l8hSMMYNFf3dxEkoTVAFJRWV+zb2ne4es+dvrTuyABPQwOANf5NKtWXgTF22YgPhIFsjFWpvow1/k0AavfcabojADYirA8Nb67Vy8sRMrxH4MQ9d5jOP2VRKlz9UG6NJ3gNgn6YgMsqAwBRNeAIiLkyseHo9uyRbqgGOp8BdoSp0JXgwyrV1w8TmGUnPhBVA4FRqb5+V4IPA6jdeyfpfACEb+GiDEdhuq6ntPWYAMpwNDKydLwa6OyTFo7lc/147iqr9Qswvtvxa2o/hHZ9Zcx1+0azrwJh51enLqazGeBpKIjQWP/zyksnYG3Hn4i2Y61VXjphrP95iBBPd1aDzp18J13cKMG6b05tUsnM79rCrIVqQfdrt6OUtoVZq5KZ3133zalNuFEC7GT8wa4WsfTpdowKG6FwowTv+NrhNUF/34siag2DsgXqGGpdFtCK4ynSHnHm5q998/fXHsEeOngadqkHipYmACKDBwBUh0NHHpz5VXET/1NENrBSsnWNsy8nSCuJpCL5Gv3KpyZvGfw/AE54CZfIQNK+ADiN6ACwfufcVdZVd4h27gQBVooXnvhVSCuJlIIANMF9yrf377s1ci8BSxIMrQ+AqvALRL9ynNmCU7iRxn5CyJtUKpuw+RkiHClb9uIrCQuaCDsDT1KStABEZQbFFnMVijwpWj2cDtJ79o5Krvb/JqjbEQitC4BFfroVX5/qzwykNoL4TdBuUm5qBKJgSznAWhONyC1rtACGQCkgAoaBkNQCV4WfnwRpoJRWySxAC+sXJyHqKQj+Kj9bfPr4p1fOAWje6byI1gTAAqvTJQ/mR7Qjn4DIqDjuCJQGywVEjTy2acy969ACzJSJPlfwc0MKq1IKeZ94ddpgqkj0J6SWFU4QeRVAEcdT4qVD93HgT4IcNwEfPnBLZhIAWmUva06IBel++MHZDY7rfp7kR5SX7melCPolG3ZyiEKn+xyWEC3AdInYcmUCn/o3HjYMajjR3R+Yt3jk1Qq+8i8lJJRAyeIgqGEBWpBK3KSSRAq2XJgTkScC3//iwVsGXmtFtdCM3602kHHprrlRaO/L4iYGbCEH2MAAjRopz28cBRwtEH90Qwqfvt6rfW4Z5r1qgfxgf4D/8mQeApwtCELI0IquHK3SWdCvzMKUP/vWtv7x6O8NDyo1JhAp2AG5bHg66yeSX1aJ5ChLeVjjB9I+Z03X4yjgWIG441oPX/p3qVo9rxeUBgn4BBIKePjlCj77TAGDnpzaJjgtJEmjtOtIMgNbKY27ldJn3zg4lMOOyHoWk8bS8uNQuFdsReRxnUmN2vxsQBNQRDkXqvhu9OSP/sIJ8ZWcLD4Qlk61EfjxqxO4ZqVGIahXCBER5dAEtPnZQGdSoxWRx3Gv2Nord0ziH1Tz7R/7pM4ObjIz037krbsghQdCQaeKxAcucfCFG5KnpPvFCAAwDI73XeygFBAqjhLhBBXHzEz7Oju4aeSBY5/EZjGNTEiNFwBjVNgMO/zg7AbxMn9si/MWkO6yli8xrgKmSsT7hx1890MZpJxQ9nMVLKOf9VkF23gTzrHFeSte5o+HH5zdgM2wp522fhbiBcBGKEDowN6hkqksAn95efdi4ijg7RLx/osdPPahDAYSAhul/np5u8TGK00RQeBblUxlHdg7AGGoUf3EC4CnQwMDyXfBD3ih1vdAKP5smXjv2lD8/pjiV6uIfzocIKHRTBYQ+AFJvgtATaO6j677f0avGiMPzawQYC+0sxKBv/y8e3WgBSgExKCn8P2P9GFdVsHw1AbfmfBtWHU8cyDAzd+bR9KRxr2wJOG4AhNMEbhycvvg8TivhfVngKiVSerrJNm3EubCTP9V8Qc8hcd/PRNbfMtQ/EN5izv3FCCQ5lYOEBEY30qybyWprwOAOG8E9QfAK2FfhSM8RL9chCgJOyguHBaK/5e/nsE7V+pY4ldfDV+aMvjV/zWPIwWLpNOkMZAkRAn9ctERHgJQ06oe6g+AHeGXuoXsAQZ+Gare214eKAEqFhhaIH5g44mvBdifs7j5e3kcyluktDRR9y+8OC0M/LJbyB4AUNOqrkPjnYlSuhi+CI+GfT71n+h8RkmYuosB8fCvpGviO3WWno3En6sQ258qYKpokU3U2/t3DgQU5UCER0sXw4+7bF79ASBCTEBNbpYiLF8RxyPQHTNc20lV/Hmf+Ma/T+OGYSe2+CoS/z//XR4/PhxgwBMELSs5seJ4hOUrk5uliInQaFvv0Y11BSu9mzAC2mU9wic4WfyPXpmAYXzxZyPxnzsU4KJkK8UHQKsII1B6dyOHxxNwczhWzbnZ79ti7nVJpCVcMGn5IQjf1QvBCfHj1PnVur0YEB/9uzyeOxhgZVLgt7S0aCWRFlvMvc652e8DlFCj+on5BAsxBj1516VFAb4jCU9CA8PyQ0eDO1/6pVB8P0bar3bzKgHu+VEJzxwIsDLVavEBEFYSngjwncm7Li1iDDrucnSNpPDwNqx825YK5cjLv6wag9Ux/Tuv9/CJaxKx6nziRKPvcz8sYvzlMlan2yA+QCilbalQhpVvR5/FPkv8ALhXLCao9986+Dr90mMq3S/LaUZPVfw7rvXwpV9KhWKq+rpMq6bPqvj3v1jGqlSL6/wq1lqV7hf6pcf23zr4OiaoG/EJNtaIuzlcldFq5wu2XChDO6fa22IiEha+lhPj6PosQ6rtwFHAsWIo/p9EY/pnG9ZdCAEYG1773c+G4q9Ot0l8gNCO2HKhbLXzBQASaRKbxgJAxGKC6uDowF5WSo+pdFY1kwW0AL4Jx9RnK8S8T0yXiePlsIHR7Dph9VAzdFxzQnwVIwCr1cTDL1dw3/NtFT96+rOKldJjB0cH9mKi8UWnmvEEKgg4PD63QWv3RdjAhbWxV/Wqumcv7Vf4zctd/Nu1Dvo9wYF5i2cPBPjr132UAiLjtqjj5DRUDR03DDt44jcy8KKmfr2BVxX/u3sruHNPAX2unOr/bx2EUoRyfGP8aw+O9r8WLle71AEAnHAHPfj2t3Tfio+Fa+zVP8FTCTBfITatd/G1jSmsSZ+akH5yxODOHxTw5pxB2ml9ENQMHRc7eLSBMf1qF+9391bwyR+E4jddH54Na43KDmkzf/zPJm+56OPN2sObtYUrCLj+odxV1onm97O+76x2jd4w7OCv/1MfBOGTtHB8sTpy9lbOYtMT85gp25YGwWJDR9wx/YVPflX8as9h25BofYHAXLdve/bVZp5+oHmvPgHAzGV/Rr90SByvro4hARAQ6E8Ivn5juvZ7tRFY/XFVWMiXZsOh1wFPoRCw7s6Ys+GoMACbFf9HB4OlEz+cVSz0S4fMXPZn1Q+b+cbmAkCEGINM3iVFgbwpOoFw6fZznFSAvB/66N7RH3rinDMUvBM5aN+5UuMvWxQETlT1XJxWeOTXQvFNA+K/NGXwib8vIOUshfgACIpOQCBvTt4lRYyh6UWmmu/LjzxoInghUuWcFyRRq/+6VU6t4+RsaAkLvRVBoAXIB8RgUuGR/5jBiqTEGtOvZqqXpgx+63t5TJctEmoJxA8htIRlDdTKvhlaNphDMhfXIujFMDE7qvkgaIWhw4kMHb/1t3nMtrhNUhciYVm3iOYDoGZCVO+OSuKcxcmod+3/TZvaoEs9NBMESoCyAQabNHTsnbb4yN/mMVvpgPhAdEL1bgCxDaCno/kA2AH+4k66JNfT+EAdAWAJpB3Bjw4EyFVY+6weGgkCJWEvnSXw6IcyTRk6bv+HAo6XbFv7Jc6C0Pgguf4Xd9KN4/w5E80FQPgaiCmVu0IS3hWsFOta8IEI0/9bOYv/8eMStJwYQauHOEFQbZzlfeJrG1O4flV88RcaOp4/2mpDRwxEFCtFSsK7Ykrlrgg7HJrbf6C5AHgcAggN/btVIu3G6Q42BAYSgt2vlPHlf4mCIEbvWT1BcJKh4z+kseXKeCN7i8V/7lCAFa02dMTFWqsSadfQvxsQNrv0fFd0BR8uEHde11wffLVVvrBhJgLkKicbOuKIDwA5n9gSid96Q0dDtLQruPEMED39ygT3KC/lIQiIBgLKEBjOCO5/sYzP/bAIHaXsZjJBMQASGpgpEffdGF/8hYaOzz1TxDOTAVZ1h/gAIAgCKi/lKRPc02wWaOzAcMsTDo/Pbgi3dzEuGP/pX8jCcfhmM8Hm7+Xxr7MGd78riT+6IdWUoWPnS+X2uHmagxBFaF3dhua1aDbQEvkBwoiLnv60B9PY07+QwAKr063JBH9+Uxr//T2h+CZ65ayH0xk6LuqeJ38hAhNQeekoC6DhLBD/oDEq3Ct23c6Zy+G6r8AGiWhiW0tG7ZvNBAv78+NEZdXQoRXw+R8W8Y32GjpaQTitWDkV+P7V+28dfL2qTZwvaSQDhMco/p5Kpj1Ya9BC406zmaD62mcY76Kq1cTX/28ZX3++jDXdLT4ACKw1Kpn2oPh70Wex9YwpXDjrZOQr+5Poz/5UuanL6BfZjjV+m80EcVg4rPupPQVk2mvoaCG04qbE+sU3MJf7hcm71pXCz9s1MWQiXCBC+gd+WaWyl7NSaIv4QPOZIM55Fo7pp5zzRXwAEMVKgSqVvVz6B34ZCGdvxfmGxsSzZqtAE6LamiTbHQRnMnScH+JHiLICTViztZHD61/fJ9xZ045MMIXZmasZlAVgnYbpxlkYBABaVh1UF2n43z/zcfs/FDCQEMhSjOm3HCoGZYGSq0cmmJrcjFJ7FogAAAiTh+CSspo2QL32r2ZpdSYIIvFfmjL49J4iMs75Kj4AQmgDkLI6eQhu+2YG7QjF9tO5S8RxPdilHQtrVRAsNnTMVmyTa/R0AdZQHNfz07lLANS0qof6A+Dq8EsDysXieinQLvn6QM0GQVcYOlqNiICW4nqpgHIxgJpW9VB/ANwcmg9EzAsszU9Bu6oTS8Q0GgRdYuhoPSShXcXS/JSIeQFATat6iLdAxBjV5PbB47B2r3I8okP73i0MgrujIDD2zEGwcJ5+hw0d7cAqxyOs3Tu5ffA4xtjGBSJqBlD5Z7hONILfGapB8KcvlvHfni3CUSd6AKvv8ZZha18JUDHARztt6GgLJFxHROSfAcQ2ijawUCQlgLrfloo5OJ2pBqoEFlidEuz86QlTiZYTEzpVNLdgpkzc9v0CnjsUYKjTho5WEq4RqGypmAug7gco7VsossrCxaIHVv6pzU37ENWxfe+AUOjjJeLX3uHiYz+fwDtXaWRcwbGCxT8dNnjgpTJ+OmVwUbumancKWl9lh1wzO/VfJ29b9Y1Gpok11oqvzQmc/ntncHCTmZkJAOhOLhxZNW1aAqvSCgkVWsGmS0TSEWRcLB/xw6xr9OCgE8zMPDV5y9CvNDpHsFFDSFduGFH1A/qRA1ir8J2fPM/f82u0fsOIZjyBXbtlzMKTLhfd27VlTOMjeSIEKZigfmtb/3hQLr2H5eJuKD2nMkNaXE9AawEGWOLXRS74OY8Jy47WiuuJygxpKD3HcnF3UC69561t/eOYoG5GfKC3bVyXcb5tG7eQ3saRzXFebxy5kN7WsfFYNlvHLqa3efS5WZabR5+O3vbxp7Lst48/E2NU2AiFGyV4x9cOrwn6+14UUWuiRuIFEgS04niKtEecuflr3/z9tUewhw6ehm1V3V4vnWuN76SLW8Vf982pTZLue5KVEnDh7C9sJZEEC/M37b995VPVsujEhXSuwG8VH3vo7L995VO2lP+OSg+oaI7B8sZao9IDypby39l/+8qnsIdOp8QHOv3EbYQFKVq5X7TlQgUq1v6Z5ydKKVsuVLRyvwhSsLGzq613tsBFLHZA9m3Pvgq//ILyMgJy+WYB0igvI/DLL+zbnn0VO5pb468VdMMTpwCh1TIOfQHsQqsdWC3jkXu34+Xf+S7ZqC979UO5NZ7gNQj6YYLltyElSWhHQMyViQ1Ht2ePNNuP3wo6HoHRoJI6uj17BMZ/VnlpoENewzZjlZcGjP9sJH4s71676HwAAMDT0XVoeXxZjxOJhPcInLjnDtMVF4GNMACgtPukLc7noXVHvYYthyS0VrY4n1fafRJA7Z47TXcEgAgxQb1va99hoXlCpbISDZIsD0irUlkRmif2be07jAnqbkj/QLcEAFDdhgaBqGgbGi1oi6eDjF41A5DhT/hv0yabO6G12HKhHIj6AgA0ur1LO+ieAAi3odEHRwf2SqX0mEr3K7CVPYNk6ENQIqmsVukBR2UHw5/0gCOprIYoCXsjWxgItEal+5Wc2N5Fd/rdfyHd9eL9CghS7PjsH0qp8BE4XhJBpclXQhKkhWitsv3azM9U4Jd+bE3whoD7AICQ9aKdy2jte3V2KGHzcwCNCUcomzg3STie2FIhT6X/MDLTds3TD3RDP8BiavMOprfq7OAuW5jxAYk/74CR8Eprle6HLecrEHmEpvTVydGLXj7dISPjb18jOvkZkL+jvEzCFuYAGwVCQ0FIX6UHXZOb2TZ529DuVtm4Wkn3BQAAjNHBvRKs23l8l14xtNVMT0fzDurY0oG0ICluQouXgS3nyxD5Cxr71cnR7MvR94f2tVXR/R8DF9qsRsZz14hWnwH528rLeCznQb9iICJ1+RZoQ9/+0JBjjk/v3n/rim3Ve2q8UNpDdwZAZCBZU0IyEeTHVSK1hZUSrKn4QkRPIyVaB47hLiUEIEqSfSKOA1suHgH4gIJ5dN/WyGVzLj/dIl/j+t1zV1noLYDcprzUGgYBWJoPLdoQQCDhMq0AIARJCqzSCVcSSdhK8dGKkxk9kkRpqQwecenOAAAQrkgWFtjI7twWJc5XVDI5zMCCfhk0ASACcRIQpQGlwUoJhHlOlP5WqTL7N0e3rz0CIL6RclEgrH7o8JpkYuDDtObjAv1+SSRDt641YFABSIh2IK4HcRRsqXTQMrhrcmv20cX30m10cQAAAAUTocF03X3HhpnNbJPAvz7cMMFeBKgKbXBQEt5hGPOGot61bzT9j7XDm3XQLgoEAFg/XnifFbMNWl/GSnmtKGcYsAlAvQ3Yn9Bxn5dcftf+O1cdDOt82G4V//yh6pOLGJlg6pJvc2RkgitOWS8/mqwCsnXBfabvJNXIBFdE15I62zX3aBZSPriHzmkLdowKE9RLUujV84ydZqOGCeoP7qHT0uDrcRpIwRhVWNCdLGzKydfSo0ePHj169OjRo0ePHj169OjRo0ePHt3I/weXl3WoAGGWVwAAAABJRU5ErkJggg==';
  const s = Math.max(15, size);
  return (
    <Image
      source={{ uri }}
      style={{ width: s, height: s, marginLeft: 3, marginRight: 1 }}
      accessibilityLabel={plan === 'pro' ? 'VAYPE Pro' : 'VAYPE Plus'}
    />
  );
}

/** Batch-load Plus/Pro plans for a list of user ids → { [userId]: 'plus'|'pro' } */
async function fetchSubscriptionPlans(userIds) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (!ids.length) return {};
  try {
    const { data: subs } = await supabase
      .from('user_subscriptions')
      .select('user_id, plan, status, current_period_end')
      .in('user_id', ids);
    const map = {};
    (subs || []).forEach(s => {
      if (s.status === 'active' && (s.plan === 'plus' || s.plan === 'pro')) {
        const stillValid = !s.current_period_end || new Date(s.current_period_end) > new Date();
        if (stillValid) map[s.user_id] = s.plan;
      }
    });
    return map;
  } catch (e) {
    console.log('fetchSubscriptionPlans', e?.message);
    return {};
  }
}

function Logo({ C }) {
  return (
    <View style={styles.logoRow}>
      <View style={styles.logoMark}>
        <Text style={styles.logoLetter}>V</Text>
        <View style={styles.logoOrbit} />
      </View>
      <Text style={[styles.logoText, { color: C.text }]}>VAYPE</Text>
    </View>
  );
}

function PostVideoPlayer({
  uri,
  style,
  onPress,
  controls = false,
  muted = true,
  autoPlay = false,
  contentFit = 'cover',
  fullscreen = false,
}) {
  const player = useVideoPlayer(uri, p => {
    p.loop = true;
    p.muted = muted;
    if (autoPlay) p.play();
  });

  useEffect(() => {
    if (!player) return undefined;
    try {
      player.muted = muted;
      player.loop = true;
      if (autoPlay) player.play();
      else player.pause();
    } catch (e) {
      // ignore play race conditions
    }
    return () => {
      try {
        player.pause();
      } catch (e) {
        // ignore
      }
    };
  }, [player, uri, muted, autoPlay]);

  const video = (
    <View style={[style, { overflow: 'hidden' }]}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        nativeControls={Boolean(controls)}
        contentFit={contentFit}
        allowsFullscreen={Boolean(fullscreen)}
        fullscreenOptions={{ enable: Boolean(fullscreen) }}
      />
    </View>
  );

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.95} onPress={onPress} style={style}>
        {video}
      </TouchableOpacity>
    );
  }
  return video;
}

function PostVideo({
  uri,
  style,
  onPress,
  controls = false,
  muted = true,
  autoPlay = false,
  contentFit = 'cover',
  fullscreen = false,
  /** When true, do not download / create a player until the user activates it */
  lazy = false,
}) {
  const [activated, setActivated] = useState(!lazy);

  if (!uri) return null;

  if (!activated) {
    const activate = () => {
      setActivated(true);
      if (typeof onPress === 'function') onPress();
    };
    return (
      <TouchableOpacity activeOpacity={0.95} onPress={activate} style={style}>
        <View style={[style, {
          overflow: 'hidden',
          backgroundColor: '#0A0A0A',
          alignItems: 'center',
          justifyContent: 'center',
        }]}>
          <View style={{
            width: 56, height: 56, borderRadius: 28,
            backgroundColor: 'rgba(0,0,0,0.55)',
            borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.35)',
            alignItems: 'center', justifyContent: 'center',
          }}>
            <Ionicons name="play" size={26} color="#FFFFFF" style={{ marginLeft: 3 }} />
          </View>
        </View>
      </TouchableOpacity>
    );
  }

  return (
    <PostVideoPlayer
      uri={uri}
      style={style}
      onPress={onPress}
      controls={controls}
      muted={muted}
      autoPlay={autoPlay}
      contentFit={contentFit}
      fullscreen={fullscreen}
    />
  );
}

function timeAgo(date) {
  if (!date) return '';
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  return new Date(date).toLocaleDateString();
}


function extractUrls(text) {
  if (!text) return [];
  const re = /https?:\/\/[^\s<>"']+/gi;
  return text.match(re) || [];
}

function extractLocationText(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (!/google\.[^/]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(raw)) return raw;
  try {
    const parsed = new URL(raw);
    const query = parsed.searchParams.get('query') || parsed.searchParams.get('q') || parsed.searchParams.get('destination');
    if (query) return query.replace(/\+/g, ' ').trim();
    const placeMatch = parsed.pathname.match(/\/place\/([^/]+)/i);
    if (placeMatch) return decodeURIComponent(placeMatch[1]).replace(/\+/g, ' ').trim();
  } catch (e) {
    const match = raw.match(/[?&](?:q|query|destination)=([^&]+)/i);
    if (match) return decodeURIComponent(match[1].replace(/\+/g, ' ')).trim();
  }
  return raw;
}

function countLabel(value) {
  if (!value) return '';
  if (value >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}K`;
  return String(value);
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [screen, setScreen] = useState('Home');
  const [feedTab, setFeedTab] = useState('For You');
  const [profileTab, setProfileTab] = useState('Posts');
  const [darkMode, setDarkMode] = useState(true);
  const [subBilling, setSubBilling] = useState('year'); // 'month' | 'year'
  const [selectedPlan, setSelectedPlan] = useState('plus'); // 'plus' | 'pro'
  const [mySubscriptionPlan, setMySubscriptionPlan] = useState(null); // 'plus' | 'pro' | null

  // ========== LONG READS ==========
  const [longReadsTab, setLongReadsTab] = useState('For You'); // For You | Following | Popular | Bookmarks
  const [longReadsArticles, setLongReadsArticles] = useState([]);
  const [longReadsHasMore, setLongReadsHasMore] = useState(true);
  const [longReadsLoading, setLongReadsLoading] = useState(false);
  const [longReadsLoadingMore, setLongReadsLoadingMore] = useState(false);
  const [longReadsCaughtUp, setLongReadsCaughtUp] = useState(false);
  const [profileArticles, setProfileArticles] = useState([]);
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [articleComposeTitle, setArticleComposeTitle] = useState('');
  const [articleComposeExcerpt, setArticleComposeExcerpt] = useState('');
  const [articleComposeBody, setArticleComposeBody] = useState('');
  const [articleComposeCover, setArticleComposeCover] = useState(null);
  const [articlePublishing, setArticlePublishing] = useState(false);
  const [editingArticleId, setEditingArticleId] = useState(null); // null = new article
  const [articleDrafts, setArticleDrafts] = useState([]);
  const [repostedArticles, setRepostedArticles] = useState([]); // in-memory + localStorage for Long Reads For You
  const repostedArticlesRef = useRef([]); // sync source so async loadLongReads never drops reposts
  const [articleLikedIds, setArticleLikedIds] = useState([]);
  const [articleBookmarkedIds, setArticleBookmarkedIds] = useState([]);
  const [articleComments, setArticleComments] = useState([]);
  const [articleCommentText, setArticleCommentText] = useState('');
  const longReadsLenRef = useRef(0);
  const longReadsLoadingMoreRef = useRef(false);
  const longReadsHasMoreRef = useRef(true);
  const LONG_READS_PAGE = 20;

  // ========== VAYPE FUND ==========
  const [fundTab, setFundTab] = useState('Projects'); // Projects | Donations
  const [fundProjects, setFundProjects] = useState([]);
  const [fundDonations, setFundDonations] = useState([]);
  const [fundProjectsHasMore, setFundProjectsHasMore] = useState(true);
  const [fundDonationsHasMore, setFundDonationsHasMore] = useState(true);
  const [fundProjectsLoading, setFundProjectsLoading] = useState(false);
  const [fundDonationsLoading, setFundDonationsLoading] = useState(false);
  const [fundDrafts, setFundDrafts] = useState([]);
  const [myCampaignsList, setMyCampaignsList] = useState([]);
  const [myCampaignsFilter, setMyCampaignsFilter] = useState('In Progress'); // In Progress | Completed
  const [campaignComposeType, setCampaignComposeType] = useState('project'); // project | donation
  const [campaignTitle, setCampaignTitle] = useState('');
  const [campaignDescription, setCampaignDescription] = useState('');
  const [campaignGoal, setCampaignGoal] = useState('');
  const [campaignEndsAt, setCampaignEndsAt] = useState('');
  const [campaignCover, setCampaignCover] = useState(null);
  const [campaignPublishing, setCampaignPublishing] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState(null);
  const fundProjectsLenRef = useRef(0);
  const fundDonationsLenRef = useRef(0);
  const fundProjectsHasMoreRef = useRef(true);
  const fundDonationsHasMoreRef = useRef(true);
  const fundLoadingMoreRef = useRef(false);
  const FUND_PAGE = 20;

  // ---------- Communities (Phase 1) ----------
  const [communityTab, setCommunityTab] = useState('Home'); // Home | Explore | Create
  const [communityHomeFilter, setCommunityHomeFilter] = useState('Trending'); // Trending | Latest | My Posts | My Communities | Bookmarks
  const [communityExploreCategory, setCommunityExploreCategory] = useState('General');
  const [communityPosts, setCommunityPosts] = useState([]);
  const [communityPostsLoading, setCommunityPostsLoading] = useState(false);
  const [communityPostsLoadingMore, setCommunityPostsLoadingMore] = useState(false);
  const [communityPostsHasMore, setCommunityPostsHasMore] = useState(true);
  const [communityRefreshing, setCommunityRefreshing] = useState(false);
  const [communityList, setCommunityList] = useState([]);
  const [joinedCommunityIds, setJoinedCommunityIds] = useState([]);
  const [communitySearchOpen, setCommunitySearchOpen] = useState(false);
  const [communitySearchText, setCommunitySearchText] = useState('');
  const [communitySearchResults, setCommunitySearchResults] = useState({ communities: [], posts: [] });
  const [communityFabSheet, setCommunityFabSheet] = useState(false);
  const [communityComposeOpen, setCommunityComposeOpen] = useState(false);
  const [communityComposeTarget, setCommunityComposeTarget] = useState(null);
  const [communityComposeText, setCommunityComposeText] = useState('');
  const [communityComposeMedia, setCommunityComposeMedia] = useState(null);
  const [communityPublishing, setCommunityPublishing] = useState(false);
  const [communityView, setCommunityView] = useState('main'); // main | detail | settings
  const [selectedCommunity, setSelectedCommunity] = useState(null);
  const [communityDetailTab, setCommunityDetailTab] = useState('Posts'); // Posts | About | Members
  const [communityDetailPosts, setCommunityDetailPosts] = useState([]);
  const [communityFocusPost, setCommunityFocusPost] = useState(null); // original post opened inside a community
  const [communityMembers, setCommunityMembers] = useState([]);
  const [communityPendingRequests, setCommunityPendingRequests] = useState([]);
  const [communityCreating, setCommunityCreating] = useState(false);
  const communityCreateLockRef = useRef(false);
  // Create form
  const [ccName, setCcName] = useState('');
  const [ccUsername, setCcUsername] = useState('');
  const [ccDescription, setCcDescription] = useState('');
  const [ccCategory, setCcCategory] = useState('');
  const [ccPrivacy, setCcPrivacy] = useState('public'); // public | private
  const [ccAllowRequests, setCcAllowRequests] = useState(true);
  const [ccRules, setCcRules] = useState('');
  const [ccCover, setCcCover] = useState(null);
  const [ccLogo, setCcLogo] = useState(null);
  const [ccCategoryOpen, setCcCategoryOpen] = useState(false);
  // Explore discovery
  const [communityDiscoverShowMore, setCommunityDiscoverShowMore] = useState({
    trending: false, popular: false, newer: false, recommended: false,
  });
  const communityPostsLenRef = useRef(0);
  const communityHasMoreRef = useRef(true);
  const communityLoadingMoreRef = useRef(false);

  const [posts, setPosts] = useState([]);
  const [bookmarkedPosts, setBookmarkedPosts] = useState([]);
  const [profile, setProfile] = useState(null);
  const [followingIds, setFollowingIds] = useState([]);
  const [followLoading, setFollowLoading] = useState({});

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [feedHasMore, setFeedHasMore] = useState(true);
  const [feedLoadingMore, setFeedLoadingMore] = useState(false);
  // New posts are detected in the background and shown through the Home pill.
  const [newPostsAvailable, setNewPostsAvailable] = useState(0);
  const [profileOwnPosts, setProfileOwnPosts] = useState([]);
  const [profileOwnReposts, setProfileOwnReposts] = useState([]);
  const [profilePostsHasMore, setProfilePostsHasMore] = useState(true);
  const [profileRepostsHasMore, setProfileRepostsHasMore] = useState(true);
  const [profilePostsLoading, setProfilePostsLoading] = useState(false);
  const [profilePostsLoadingMore, setProfilePostsLoadingMore] = useState(false);
  const [hashtagSuggestions, setHashtagSuggestions] = useState([]);
  const [trendingHashtags, setTrendingHashtags] = useState([]);
  const [composer, setComposer] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [selectedMedia, setSelectedMedia] = useState(null);
  const [quotePost, setQuotePost] = useState(null);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [searchText, setSearchText] = useState('');

  const FEED_PAGE_SIZE = 20;
  const scrollRef = useRef(null);
  const composerInputRef = useRef(null);
  const chatScrollRef = useRef(null);
  const postsLenRef = useRef(0);
  const feedPostsRef = useRef(posts);
  const pendingFeedPostIdsRef = useRef(new Set());
  const feedReadyRef = useRef(false);
  const feedRawOffsetRef = useRef(0); // DB range cursor (not display length)
  /** Keyset cursor: last loaded row { created_at, id } for stable pagination */
  const feedCursorRef = useRef(null);
  const feedLoadingMoreRef = useRef(false);
  const feedHasMoreRef = useRef(true);
  /** Prevent concurrent identical feed requests */
  const feedInFlightRef = useRef(false);
  const profilePostsHasMoreRef = useRef(true);
  const profileRepostsHasMoreRef = useRef(true);
  const profileOwnPostsLenRef = useRef(0);
  const profileOwnRepostsLenRef = useRef(0);
  const profilePostsRawOffsetRef = useRef(0);
  const profileRepostsRawOffsetRef = useRef(0);
  const profileLoadingMoreRef = useRef(false);

  const [selectedPost, setSelectedPost] = useState(null);
  const [discussionReturnScreen, setDiscussionReturnScreen] = useState('Home');
  const [replies, setReplies] = useState([]);
  const [replyText, setReplyText] = useState('');
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  const [settingsName, setSettingsName] = useState('');
  const [settingsHandle, setSettingsHandle] = useState('');
  const [settingsBio, setSettingsBio] = useState('');
  const [settingsLocation, setSettingsLocation] = useState('');
  const [settingsLocationVisible, setSettingsLocationVisible] = useState(true);
  const [settingsWebsite, setSettingsWebsite] = useState('');
  const [settingsBirthDate, setSettingsBirthDate] = useState('');
  const [settingsWork, setSettingsWork] = useState('');
  const [settingsPhone, setSettingsPhone] = useState('');
  const [settingsContactEmail, setSettingsContactEmail] = useState('');
  const [settingsContactNote, setSettingsContactNote] = useState('');
  const [contactVisible, setContactVisible] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingImage, setUploadingImage] = useState('');
  const [handleAvailability, setHandleAvailability] = useState('');
  const [checkingHandle, setCheckingHandle] = useState(false);

  // Phase 2: notifications.
  const [notifications, setNotifications] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);

  // Phase 2: followers and following lists.
  const [people, setPeople] = useState([]);
  const [peopleTitle, setPeopleTitle] = useState('Followers');
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleOwnerId, setPeopleOwnerId] = useState(null);
  const [peopleReturnScreen, setPeopleReturnScreen] = useState('Profile');

  // Phase 2: public profiles.
  const [viewedProfile, setViewedProfile] = useState(null);
  const [viewedUserId, setViewedUserId] = useState(null);
  const [publicPosts, setPublicPosts] = useState([]);
  const [publicProfileLoading, setPublicProfileLoading] = useState(false);
  const [profileCounts, setProfileCounts] = useState({
    followers: 0, following: 0,
  });

  // Private messaging
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [messageText, setMessageText] = useState('');
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);

  // X-style post menu (three dots)
  const [menuPost, setMenuPost] = useState(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [replyPermVisible, setReplyPermVisible] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  const [editText, setEditText] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [hiddenPostIds, setHiddenPostIds] = useState([]);
  const [mutedIds, setMutedIds] = useState([]);
  const [blockedIds, setBlockedIds] = useState([]);

  // ========== DAILY VAYPE STATE ==========
  const [dailyVaypeMode, setDailyVaypeMode] = useState(null); // null | 'create' | 'feed' | 'detail'
  const [myTodayVaype, setMyTodayVaype] = useState(null);
  const [dailyVaypeMedia, setDailyVaypeMedia] = useState(null);
  const [dailyVaypeCaption, setDailyVaypeCaption] = useState('');
  const [dailyVaypeCategory, setDailyVaypeCategory] = useState(null);
  const [publishingDailyVaype, setPublishingDailyVaype] = useState(false);
  const [dailyVaypeFeed, setDailyVaypeFeed] = useState([]);
  const [dailyVaypeIndex, setDailyVaypeIndex] = useState(0);
  const [dailyMediaBox, setDailyMediaBox] = useState({ w: SCREEN_W, h: Math.round(SCREEN_H * 0.45) });
  const [selectedDailyCategory, setSelectedDailyCategory] = useState('General');
  const [showMoreCategories, setShowMoreCategories] = useState(false);
  const [dailyTop10, setDailyTop10] = useState([]);
  const [userDailyHistory, setUserDailyHistory] = useState([]);
  const [dailyVoteMap, setDailyVoteMap] = useState({}); // vaypeId -> 'up'|'down'
  // IDs removed this session (keeps deleted VAYPEs hidden if DB RLS blocks write)
  const [deletedVaypeIds, setDeletedVaypeIds] = useState([]);
  const [dailyVaypeMenuItem, setDailyVaypeMenuItem] = useState(null); // for profile VAYPE 3-dot sheet
  const [homeHeaderVisible, setHomeHeaderVisible] = useState(true);
  const [bottomNavVisible, setBottomNavVisible] = useState(true);
  const [profileStickyVisible, setProfileStickyVisible] = useState(false);
  const [sideDrawerOpen, setSideDrawerOpen] = useState(false);
  const sideDrawerAnim = useRef(new Animated.Value(0)).current;
  const sideDrawerOpenRef = useRef(false);
  const drawerScrollRef = useRef(null);
  const bottomNavAnim = useRef(new Animated.Value(0)).current; // 0 = shown, 1 = hidden
  const screenRef = useRef(screen);
  useEffect(() => { screenRef.current = screen; }, [screen]);
  useEffect(() => { sideDrawerOpenRef.current = sideDrawerOpen; }, [sideDrawerOpen]);
  const [exploreTab, setExploreTab] = useState('For You');
  const [exploreMainTab, setExploreMainTab] = useState('Trending');
  const [explorePeople, setExplorePeople] = useState([]);
  const [exploreTrends, setExploreTrends] = useState([]);
  const [searchPeople, setSearchPeople] = useState([]);
  const [searchPosts, setSearchPosts] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [selectedExploreCategory, setSelectedExploreCategory] = useState('Trending');
  const [selectedExploreTopic, setSelectedExploreTopic] = useState(null);
  const [exploreTopicPosts, setExploreTopicPosts] = useState([]);
  const [exploreTopicLoading, setExploreTopicLoading] = useState(false);
  // Dynamic top topics per category (refreshed every 5 minutes)
  const [dynamicCategoryTopics, setDynamicCategoryTopics] = useState({});
  const exploreRefreshTimerRef = useRef(null);
  const lastHomeScrollY = useRef(0);
  const homePullStartY = useRef(null);
  const homePullTriggered = useRef(false);
  const chatLastReadAtRef = useRef({}); // { [partnerId]: ISO timestamp when user opened chat }
  const chatLastReadMsgIdRef = useRef({}); // { [partnerId]: latest message id when chat was opened }
  const activeConversationIdRef = useRef(null);
  // Only apply the latest loadConversations result (prevents badge 3→1 race flashes)
  const conversationsLoadGenRef = useRef(0);
  const notificationsSigRef = useRef('');
  const lastProfileScrollY = useRef(0);
  const [dailyStatsMap, setDailyStatsMap] = useState({}); // vaypeId -> {up, down, total, upPct, downPct}

  const [menuConfirm, setMenuConfirm] = useState(null); // null | 'engagements'
  const [engagementStats, setEngagementStats] = useState({
    likes: 0, replies: 0, reposts: 0,
    impressions: 0, linkClicks: 0, loading: false,
  });
  const recordedImpressionsRef = useRef(new Set());
  const dailyVaypeIndexRef = useRef(0);
  const dailyVaypeFeedLenRef = useRef(0);


  const C = darkMode ? THEMES.dark : THEMES.light;
  const user = session?.user;

  const openComposer = () => {
    setComposer('');
    setSelectedMedia(null);
    setQuotePost(null);
    setScreen('Compose');
  };

  const openQuoteComposer = post => {
    const target = post?.originalPost || post;
    if (!target) return;
    setComposer('');
    setSelectedMedia(null);
    setQuotePost({
      ...target,
      author: target.author || post.author,
      likeCount: post.likeCount ?? target.likeCount,
      replyCount: post.replyCount ?? target.replyCount,
      repostCount: post.repostCount ?? target.repostCount,
    });
    closePostMenu();
    setScreen('Compose');
  };

  const pickPostMedia = async () => {
    if (mediaUploading || publishing) return;

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          'Permission needed',
          'Please allow VAYPE to access your photo library.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: false,
        quality: 0.85,
        videoMaxDuration: 120,
      });

      if (result.canceled || !result.assets?.[0]?.uri) return;

      const asset = result.assets[0];
      const isVideo = asset.type === 'video' ||
        asset.mimeType?.startsWith('video/');

      setSelectedMedia({
        uri: asset.uri,
        type: isVideo ? 'video' : 'image',
        mimeType: asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
        fileName: asset.fileName || null,
      });
    } catch (error) {
      Alert.alert(
        'Unable to select media',
        error.message || 'Please try again.'
      );
    }
  };

  const renderPostMedia = post => {
    if (!post?.media_url) return null;

    // Tapping media opens the post thread (comments, like, repost) — same as X
    const openPost = () => openDiscussion(post);

    if (post.media_type === 'video') {
      return (
        <PostVideo
          uri={post.media_url}
          style={styles.postMedia}
          onPress={openPost}
          controls={false}
          fullscreen={false}
          muted
          lazy
          autoPlay={false}
          contentFit="contain"
        />
      );
    }

    return (
      <TouchableOpacity activeOpacity={0.95} onPress={openPost}>
        <CachedImage
          uri={post.media_url}
          style={styles.postMedia}
          resizeMode="cover"
        />
      </TouchableOpacity>
    );
  };

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) console.log('Session error:', error.message);
      setSession(data?.session || null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        if (mounted) setSession(newSession);
      }
    );

    return () => {
      mounted = false;
      listener?.subscription?.unsubscribe();
    };
  }, []);

  const loadProfile = useCallback(async () => {
    if (!user?.id) return;
    const { data, error } = await supabase.from('profiles')
      .select('*').eq('id', user.id).maybeSingle();

    if (error) {
      console.log('Profile error:', error.message);
      return;
    }

    // Load VAYPE Plus / Pro subscription for verified badge
    try {
      const { data: sub } = await supabase
        .from('user_subscriptions')
        .select('plan, status, current_period_end')
        .eq('user_id', user.id)
        .maybeSingle();
      if (sub && sub.status === 'active' && (sub.plan === 'plus' || sub.plan === 'pro')) {
        const stillValid = !sub.current_period_end || new Date(sub.current_period_end) > new Date();
        setMySubscriptionPlan(stillValid ? sub.plan : null);
      } else {
        setMySubscriptionPlan(null);
      }
    } catch (e) {
      console.log('Subscription load:', e?.message);
      setMySubscriptionPlan(null);
    }

    if (data) {
      setProfile(data);
    } else {
      const { data: created, error: createError } = await supabase
        .from('profiles')
        .insert({
          id: user.id,
          username: `user_${user.id.slice(0, 8)}`,
          display_name: 'VAYPE User',
        }).select().single();

      if (createError) console.log('Create profile:', createError.message);
      else setProfile(created);
    }
  }, [user?.id]);

  const openSettings = () => {
    setSettingsName(profile?.display_name || '');
    setSettingsHandle(profile?.username || '');
    setSettingsBio(profile?.bio || '');
    setSettingsLocation(profile?.location || '');
    setSettingsLocationVisible(profile?.location_visible !== false);
    setSettingsWebsite(profile?.website || '');
    setSettingsBirthDate(profile?.birth_date || '');
    setSettingsWork(profile?.work || '');
    setSettingsPhone(profile?.phone || '');
    setSettingsContactEmail(profile?.contact_email || user?.email || '');
    setSettingsContactNote(profile?.contact_note || '');
    setHandleAvailability('');
    setCheckingHandle(false);
    setScreen('Settings');
  };

  const openEditProfile = () => openSettings();

  const shareProfile = async () => {
    const handle = profile?.username || 'user';
    const name = profile?.display_name || 'VAYPE User';
    const link = `${SHARE_ORIGIN}/@${handle}`;
    const message = `${name} (@${handle}) on VAYPE\n${link}`;
    try {
      await Share.share({
        message,
        title: `${name} on VAYPE`,
        url: link, // helps some platforms attach a rich link preview
      });
    } catch (e) {
      console.log('Share profile error:', e?.message);
    }
  };

  const openProfileWebsite = async (url) => {
    if (!url) return;
    let href = String(url).trim();
    if (!href) return;
    if (!/^https?:\/\//i.test(href)) href = `https://${href}`;
    try {
      await Linking.openURL(href);
    } catch (e) {
      Alert.alert('Unable to open link', href);
    }
  };

  const openGoogleMaps = async location => {
    const place = String(location || profile?.location || '').trim();
    if (!place) return;
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
    try { await Linking.openURL(url); }
    catch (e) { Alert.alert('Unable to open Google Maps'); }
  };

  const openDirections = async (location) => {
    const place = String(location || profile?.location || '').trim();
    if (!place) {
      Alert.alert('No location', 'Add a location in Edit profile first.');
      return;
    }
    const q = encodeURIComponent(place);
    const url = Platform.OS === 'ios'
      ? `http://maps.apple.com/?daddr=${q}`
      : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
    try { await Linking.openURL(url); }
    catch (e) { await openGoogleMaps(place); }
  };

  const openContact = () => {
    const email = profile?.contact_email || user?.email;
    const phone = profile?.phone;
    if (!email && !phone) {
      Alert.alert('No contact info', 'Add a phone number or contact email in Edit Profile.');
      return;
    }
    setContactVisible(true);
  };

  useEffect(() => {
    if (screen !== 'Settings' || !user?.id) {
      setCheckingHandle(false);
      return;
    }

    const handle = settingsHandle.trim().replace(/^@+/, '').toLowerCase();

    if (!/^[a-z0-9_]{3,20}$/.test(handle)) {
      setHandleAvailability('');
      setCheckingHandle(false);
      return;
    }

    if (handle === String(profile?.username || '').toLowerCase()) {
      setHandleAvailability('available');
      setCheckingHandle(false);
      return;
    }

    let active = true;
    setHandleAvailability('checking');
    setCheckingHandle(true);

    const timer = setTimeout(async () => {
      try {
        const { data, error } = await supabase.from('profiles')
          .select('id').eq('username', handle)
          .neq('id', user.id).maybeSingle();

        if (!active) return;
        if (error) {
          console.log('Handle check error:', error.message);
          setHandleAvailability('error');
          return;
        }
        setHandleAvailability(data ? 'taken' : 'available');
      } catch (error) {
        if (!active) return;
        console.log('Handle check error:', error.message);
        setHandleAvailability('error');
      } finally {
        if (active) setCheckingHandle(false);
      }
    }, 450);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [settingsHandle, screen, user?.id, profile?.username]);

  const saveSettings = async () => {
    if (!user?.id || savingSettings) return;

    const name = settingsName.trim();
    const handle = settingsHandle.trim().replace(/^@+/, '').toLowerCase();
    const bio = settingsBio.trim();
    const location = extractLocationText(settingsLocation);
    const website = settingsWebsite.trim();
    const birthDate = settingsBirthDate.trim();
    const work = settingsWork.trim();
    const phone = settingsPhone.trim();
    const contactEmail = settingsContactEmail.trim();
    const contactNote = settingsContactNote.trim();

    if (!name) {
      Alert.alert('Display name required', 'Please enter a display name.');
      return;
    }
    if (name.length > 40) {
      Alert.alert('Display name too long', 'Use 40 characters or fewer.');
      return;
    }
    if (!/^[a-z0-9_]{3,20}$/.test(handle)) {
      Alert.alert('Invalid handle',
        'Use 3–20 characters: lowercase letters, numbers, and underscores only.');
      return;
    }
    if (bio.length > 160) {
      Alert.alert('Bio too long', 'Your bio can contain up to 160 characters.');
      return;
    }

    setSavingSettings(true);
    try {
      const { data: existing, error: checkError } = await supabase
        .from('profiles').select('id').eq('username', handle)
        .neq('id', user.id).maybeSingle();

      if (checkError) throw checkError;
      if (existing) {
        setHandleAvailability('taken');
        Alert.alert('Username already taken',
          `The handle @${handle} is already being used. Please choose a different username.`);
        return;
      }

      const updatePayload = {
        display_name: name,
        username: handle,
        bio,
        location: location || null,
        location_visible: settingsLocationVisible,
        website: website || null,
        birth_date: birthDate || null,
        work: work || null,
        phone: phone || null,
        contact_email: contactEmail || null,
        contact_note: contactNote || null,
      };

      let { data: updated, error } = await supabase.from('profiles')
        .update(updatePayload)
        .eq('id', user.id).select().single();

      if (error && (error.message || '').toLowerCase().includes('column')) {
        // Retry without the optional location privacy column so existing profiles
        // continue saving until the one-line migration below has been applied.
        const compatiblePayload = { ...updatePayload };
        delete compatiblePayload.location_visible;
        const retry = await supabase.from('profiles')
          .update(compatiblePayload).eq('id', user.id).select().single();
        updated = retry.data;
        error = retry.error;
        if (!error) {
          Alert.alert(
            'Profile saved',
            'Your profile details were saved. To enable the location privacy switch, add the location_visible column in Supabase.'
          );
        }
      }

      if (error) {
        if (error.code === '23505') {
          setHandleAvailability('taken');
          Alert.alert('Username already taken',
            `The handle @${handle} is already being used. Please choose another one.`);
          return;
        }
        throw error;
      }

      setProfile(updated);
      setHandleAvailability('available');
      setScreen('Profile');
      Alert.alert('Saved', 'Your profile settings have been updated.');
    } catch (error) {
      Alert.alert('Unable to save', error.message || 'Please try again.');
    } finally {
      setSavingSettings(false);
    }
  };

  const pickAndUploadImage = async kind => {
    if (!user?.id || uploadingImage) return;
    setUploadingImage(kind);

    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed',
          'Please allow VAYPE to access your photo library.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: kind === 'avatar' ? [1, 1] : [16, 5],
        quality: 0.85,
      });

      if (result.canceled || !result.assets?.[0]?.uri) return;

      const asset = result.assets[0];
      const response = await fetch(asset.uri);
      const blob = await response.blob();
      const extension = (asset.fileName?.split('.').pop() || 'jpg')
        .toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `${user.id}/${kind}-${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from('profile-images').upload(path, blob, {
          contentType: asset.mimeType || 'image/jpeg',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage
        .from('profile-images').getPublicUrl(path);

      const field = kind === 'avatar' ? 'avatar_url' : 'cover_url';
      const imageUrl = `${publicData.publicUrl}?v=${Date.now()}`;

      const { data: updated, error: updateError } = await supabase
        .from('profiles').update({ [field]: imageUrl })
        .eq('id', user.id).select().single();

      if (updateError) throw updateError;
      setProfile({ ...updated, [field]: imageUrl });
      Alert.alert('Photo updated',
        kind === 'avatar'
          ? 'Your profile picture has been updated.'
          : 'Your cover photo has been updated.');
    } catch (error) {
      console.log('Image upload error:', error);
      Alert.alert('Upload failed',
        error.message || 'Unable to upload the image. Please try again.');
    } finally {
      setUploadingImage('');
    }
  };

  const loadFollowing = useCallback(async () => {
    if (!user?.id) {
      setFollowingIds([]);
      return;
    }
    try {
      const { data, error } = await supabase.from('follows')
        .select('following_id').eq('follower_id', user.id);
      if (error) throw error;
      setFollowingIds([...new Set((data || []).map(row => row.following_id))]);
    } catch (error) {
      console.log('Following error:', error.message);
    }
  }, [user?.id]);

  const loadMutesAndBlocks = useCallback(async () => {
    if (!user?.id) {
      setMutedIds([]);
      setBlockedIds([]);
      return;
    }
    try {
      const [mutesRes, blocksRes] = await Promise.all([
        supabase.from('mutes').select('muted_user_id').eq('user_id', user.id),
        supabase.from('blocks').select('blocked_id').eq('blocker_id', user.id),
      ]);
      if (!mutesRes.error && mutesRes.data) {
        setMutedIds(mutesRes.data.map(r => r.muted_user_id).filter(Boolean));
      }
      if (!blocksRes.error && blocksRes.data) {
        setBlockedIds(blocksRes.data.map(r => r.blocked_id).filter(Boolean));
      }
    } catch (error) {
      console.log('Mutes/blocks load error:', error.message);
    }
  }, [user?.id]);

  // ========== DAILY VAYPE FUNCTIONS ==========
  const loadMyTodayVaype = useCallback(async () => {
    if (!user?.id) { setMyTodayVaype(null); return; }
    try {
      const cycle = getUtcDay();
      const { data, error } = await supabase
        .from('daily_vyros')
        .select('*')
        .eq('user_id', user.id)
        .eq('daily_cycle', cycle)
        .eq('status', 'active')
        .maybeSingle();
      if (error) console.log('loadMyTodayVaype', error.message);
      // Hide ids deleted this session (covers RLS that blocks permanent delete)
      if (data && deletedVaypeIds.includes(String(data.id))) {
        setMyTodayVaype(null);
      } else {
        setMyTodayVaype(data || null);
      }
    } catch (e) {
      console.log('loadMyTodayVaype err', e?.message);
    }
  }, [user?.id, deletedVaypeIds]);

  const loadUserDailyHistory = useCallback(async (targetUserId) => {
    if (!targetUserId) {
      setUserDailyHistory([]);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('daily_vyros')
        .select('*')
        .eq('user_id', targetUserId)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(60);
      if (error) throw error;
      // Also drop any status that is not clearly active (null/deleted)
      let rows = (data || []).filter(r => {
        const st = String(r.status || 'active').toLowerCase();
        return st === 'active' && !deletedVaypeIds.includes(String(r.id));
      });
      const ids = rows.map(r => r.id);
      let statsMap = {};
      if (ids.length) {
        const { data: allVotes } = await supabase
          .from('daily_vyro_votes')
          .select('vyro_id,vote_type')
          .in('vyro_id', ids);
        const agg = {};
        (allVotes || []).forEach(v => {
          if (!agg[v.vyro_id]) agg[v.vyro_id] = { up: 0, down: 0 };
          if (v.vote_type === 'up') agg[v.vyro_id].up += 1;
          else agg[v.vyro_id].down += 1;
        });
        Object.keys(agg).forEach(id => {
          const t = agg[id].up + agg[id].down;
          statsMap[id] = {
            up: agg[id].up,
            down: agg[id].down,
            total: t,
            upPct: t ? Math.round((agg[id].up / t) * 100) : 0,
            downPct: t ? Math.round((agg[id].down / t) * 100) : 0,
          };
        });
      }
      setDailyStatsMap(prev => ({ ...prev, ...statsMap }));
      setUserDailyHistory(rows);
    } catch (e) {
      console.log('loadUserDailyHistory', e?.message);
      setUserDailyHistory([]);
    }
  }, [deletedVaypeIds]);

  const deleteDailyVaype = async (vaype) => {
    if (!user?.id || !vaype?.id) return;
    // Own profile history is always the current user; also accept explicit user_id match
    const owns = !vaype.user_id || String(vaype.user_id) === String(user.id);
    if (!owns) return;

    const runDelete = async () => {
      const id = String(vaype.id);
      // Remember locally so Profile VAYPE stays clean after tab switches
      setDeletedVaypeIds(prev => (prev.includes(id) ? prev : [...prev, id]));
      if (String(myTodayVaype?.id) === id) setMyTodayVaype(null);
      setUserDailyHistory(h => h.filter(x => String(x.id) !== id));
      setDailyVaypeFeed(f => f.filter(x => String(x.id) !== id));

      try {
        // 1) Hard delete (preferred)
        const hard = await supabase
          .from('daily_vyros')
          .delete()
          .eq('id', vaype.id)
          .eq('user_id', user.id)
          .select('id');

        if (!hard.error && hard.data && hard.data.length > 0) {
          Alert.alert('Deleted', 'Your Daily VAYPE was removed.');
          return;
        }

        // 2) Soft-delete status
        const soft = await supabase
          .from('daily_vyros')
          .update({ status: 'deleted' })
          .eq('id', vaype.id)
          .eq('user_id', user.id)
          .select('id');

        if (!soft.error && soft.data && soft.data.length > 0) {
          Alert.alert('Deleted', 'Your Daily VAYPE was removed.');
          return;
        }

        // 3) Soft-delete without status column name issues
        const soft2 = await supabase
          .from('daily_vyros')
          .update({ status: 'deleted' })
          .eq('id', vaype.id)
          .select('id');

        if (!soft2.error && soft2.data && soft2.data.length > 0) {
          Alert.alert('Deleted', 'Your Daily VAYPE was removed.');
          return;
        }

        // UI already hides it via deletedVaypeIds; warn about RLS for permanence
        console.log('deleteDailyVaype db result', hard.error?.message, soft.error?.message, soft2.error?.message);
        Alert.alert(
          'Removed from this session',
          'It is hidden on your profile now. To delete permanently in the database, run in Supabase SQL:\n\n'
          + 'create policy "Users can delete own daily_vyros" on daily_vyros\n'
          + '  for delete to authenticated using (auth.uid() = user_id);\n\n'
          + 'create policy "Users can update own daily_vyros" on daily_vyros\n'
          + '  for update to authenticated using (auth.uid() = user_id);'
        );
      } catch (e) {
        console.log('deleteDailyVaype', e?.message);
        Alert.alert(
          'Removed from this session',
          (e?.message || 'DB write blocked')
          + '\n\nHidden on your profile for now. Add DELETE/UPDATE RLS on daily_vyros for a permanent delete.'
        );
      }
    };

    // Confirm — works on native; on web some builds need a plain confirm fallback
    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
      if (window.confirm('Delete Daily VAYPE? This cannot be undone.')) {
        await runDelete();
      }
      return;
    }

    Alert.alert(
      'Delete Daily VAYPE?',
      'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => { runDelete(); } },
      ]
    );
  };

  const shareDailyVaype = async (vaype) => {
    if (!vaype) return;
    const caption = (vaype.caption || 'My Daily VAYPE').trim();
    const author = vaype.author || {};
    const name = author.display_name || author.username || 'VAYPE';
    const handle = author.username ? `@${author.username}` : '';
    const header = handle ? `${name} (${handle})` : name;
    const category = vaype.category ? ` · ${vaype.category}` : '';
    const link = `${SHARE_ORIGIN}/daily/${vaype.id}`;
    const message = `${header}${category}\n“${caption}”\n\n${link}`;
    try {
      await Share.share({
        message,
        title: 'Daily VAYPE',
        url: link,
      });
    } catch (e) {
      console.log('shareDailyVaype', e?.message);
    }
  };


  const loadDailyVaypeFeed = useCallback(async (category = 'General') => {
    if (!user?.id) return;
    try {
      const cycle = getUtcDay();
      let q = supabase
        .from('daily_vyros')
        .select('*')
        .eq('daily_cycle', cycle)
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(40);
      if (category && category !== 'General') {
        q = q.eq('category', category);
      }
      const { data, error } = await q;
      if (error) throw error;
      const rows = (data || []).filter(r => !deletedVaypeIds.includes(String(r.id)));
      // load authors
      const uids = [...new Set(rows.map(r => r.user_id))];
      let profileMap = {};
      if (uids.length) {
        const { data: profiles } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url').in('id', uids);
        const __subMap = await fetchSubscriptionPlans((profiles || []).map(p => p.id));
      (profiles || []).forEach(p => { profileMap[p.id] = { ...p, subscription_plan: __subMap[p.id] || null }; });
      }
      // load votes for current user + stats
      const ids = rows.map(r => r.id);
      let voteMap = {};
      let statsMap = {};
      if (ids.length) {
        const { data: myVotes } = await supabase.from('daily_vyro_votes')
          .select('vyro_id,vote_type').eq('voter_id', user.id).in('vyro_id', ids);
        (myVotes || []).forEach(v => { voteMap[v.vyro_id] = v.vote_type; });
        const { data: allVotes } = await supabase.from('daily_vyro_votes')
          .select('vyro_id,vote_type').in('vyro_id', ids);
        const agg = {};
        (allVotes || []).forEach(v => {
          if (!agg[v.vyro_id]) agg[v.vyro_id] = { up: 0, down: 0 };
          if (v.vote_type === 'up') agg[v.vyro_id].up += 1;
          else agg[v.vyro_id].down += 1;
        });
        Object.keys(agg).forEach(id => {
          const t = agg[id].up + agg[id].down;
          statsMap[id] = {
            up: agg[id].up,
            down: agg[id].down,
            total: t,
            upPct: t ? Math.round((agg[id].up / t) * 100) : 0,
            downPct: t ? Math.round((agg[id].down / t) * 100) : 0,
          };
        });
      }
      setDailyVoteMap(voteMap);
      setDailyStatsMap(statsMap);
      let feedRows = rows.map(r => ({
        ...r,
        author: profileMap[r.user_id] || { display_name: 'VAYPE User', username: 'user' },
      }));
      // Keep the viewer's own Daily VAYPE first when present in this category
      try {
        const myId = myTodayVaype?.id ? String(myTodayVaype.id) : null;
        if (myId) {
          const mine = feedRows.find(r => String(r.id) === myId);
          if (mine) {
            feedRows = [mine, ...feedRows.filter(r => String(r.id) !== myId)];
          } else if (String(myTodayVaype.category || 'General') === String(category)) {
            const author = profileMap[user.id] || {
              display_name: profile?.display_name || 'VAYPE User',
              username: profile?.username || 'user',
              avatar_url: profile?.avatar_url || null,
              subscription_plan: null,
            };
            // attach own plan
            feedRows = [{ ...myTodayVaype, author }, ...feedRows];
          }
        }
      } catch (_) {}
      setDailyVaypeFeed(feedRows);
      setDailyVaypeIndex(0);
    } catch (e) {
      console.log('loadDailyVaypeFeed', e?.message);
      setDailyVaypeFeed([]);
    }
  }, [user?.id, deletedVaypeIds, myTodayVaype, profile]);

  const loadDailyTop10 = useCallback(async (category = 'General') => {
    try {
      const cycle = getUtcDay();
      const { data, error } = await supabase
        .from('daily_vyro_rankings')
        .select('*, daily_vyros(*)')
        .eq('daily_cycle', cycle)
        .eq('category', category)
        .order('rank', { ascending: true })
        .limit(10);
      if (error) {
        // rankings table may be empty until first refresh — fall back to live calc
        console.log('rankings empty or error', error.message);
        setDailyTop10([]);
        return;
      }
      let rows = data || [];
      // Enrich with creator profiles (shared by Daily VAYPE + VAYPE Awards)
      const uids = [...new Set(rows.map(r => (r.daily_vyros || r)?.user_id).filter(Boolean))];
      if (uids.length) {
        try {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id,username,display_name,avatar_url')
            .in('id', uids);
          const map = {};
          const __subMap2 = await fetchSubscriptionPlans((profiles || []).map(p => p.id));
      (profiles || []).forEach(p => { map[p.id] = { ...p, subscription_plan: __subMap2[p.id] || null }; });
          rows = rows.map(r => {
            const v = r.daily_vyros || r;
            const p = map[v?.user_id];
            return {
              ...r,
              author: p ? {
                id: p.id,
                username: p.username || 'user',
                display_name: p.display_name || p.username || 'VAYPE User',
                avatar_url: p.avatar_url || null,
                subscription_plan: p.subscription_plan || null,
              } : r.author || null,
            };
          });
        } catch (_) {}
      }
      setDailyTop10(rows);
    } catch (e) {
      setDailyTop10([]);
    }
  }, []);

  // Shared 5-minute refresh for General Top 10 (Daily VAYPE + VAYPE Awards stay in sync)
  useEffect(() => {
    if (!user?.id) return undefined;
    loadDailyTop10('General');
    const timer = setInterval(() => {
      loadDailyTop10('General');
    }, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [user?.id, loadDailyTop10]);

  const publishDailyVaype = async () => {
    if (!user?.id || publishingDailyVaype) return;
    if (!dailyVaypeMedia) {
      Alert.alert('Media required', 'Add a photo or video for your Daily VAYPE.');
      return;
    }
    if (!dailyVaypeCaption.trim()) {
      Alert.alert('Caption required', 'Write a short caption.');
      return;
    }
    if (!dailyVaypeCategory) {
      Alert.alert('Category required', 'Select one of the 20 categories.');
      return;
    }
    setPublishingDailyVaype(true);
    try {
      const response = await fetch(dailyVaypeMedia.uri);
      const blob = await response.blob();
      const ext = (dailyVaypeMedia.fileName?.split('.').pop() || (dailyVaypeMedia.type === 'video' ? 'mp4' : 'jpg'))
        .toLowerCase().replace(/[^a-z0-9]/g, '') || (dailyVaypeMedia.type === 'video' ? 'mp4' : 'jpg');
      const path = `${user.id}/daily-vaype/${Date.now()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from('post-media')
        .upload(path, blob, {
          contentType: dailyVaypeMedia.mimeType || (dailyVaypeMedia.type === 'video' ? 'video/mp4' : 'image/jpeg'),
          upsert: false,
        });
      if (uploadError) throw uploadError;
      const { data: publicData } = supabase.storage.from('post-media').getPublicUrl(path);
      const { data, error } = await supabase.from('daily_vyros').insert({
        user_id: user.id,
        media_url: publicData.publicUrl,
        media_type: dailyVaypeMedia.type,
        caption: dailyVaypeCaption.trim(),
        category: dailyVaypeCategory,
        daily_cycle: getUtcDay(),
      }).select().single();
      if (error) {
        if (error.code === '23505') {
          Alert.alert('Already published', 'You can only publish one Daily VAYPE per UTC day.');
        } else throw error;
        return;
      }
      setMyTodayVaype(data);
      setDailyVaypeMedia(null);
      setDailyVaypeCaption('');
      setDailyVaypeCategory(null);
      setDailyVaypeMode(null);
      setProfileTab('VAYPE');
      Alert.alert('Published', 'Your Daily VAYPE is live for today.');
      await loadMyTodayVaype();
      await loadUserDailyHistory(user.id);
    } catch (e) {
      console.log('publishDailyVaype', e);
      Alert.alert('Unable to publish', e.message || 'Please try again.');
    } finally {
      setPublishingDailyVaype(false);
    }
  };

  const castDailyVote = async (vaype, voteType) => {
    if (!user?.id || !vaype?.id) return;
    if (vaype.user_id === user.id) {
      Alert.alert('Not allowed', 'You cannot vote on your own Daily VAYPE.');
      return;
    }
    const prev = dailyVoteMap[vaype.id] || null;
    // Optimistic UI update
    setDailyVoteMap(m => ({ ...m, [vaype.id]: voteType }));
    // Optimistic stats tweak
    setDailyStatsMap(m => {
      const cur = m[vaype.id] || { up: 0, down: 0, total: 0, upPct: 0, downPct: 0 };
      let up = cur.up;
      let down = cur.down;
      if (prev === 'up') up = Math.max(0, up - 1);
      if (prev === 'down') down = Math.max(0, down - 1);
      if (voteType === 'up') up += 1;
      if (voteType === 'down') down += 1;
      const total = up + down;
      return {
        ...m,
        [vaype.id]: {
          up, down, total,
          upPct: total ? Math.round((up / total) * 100) : 0,
          downPct: total ? Math.round((down / total) * 100) : 0,
        },
      };
    });

    try {
      if (prev) {
        const { error } = await supabase.from('daily_vyro_votes')
          .update({ vote_type: voteType, updated_at: new Date().toISOString() })
          .eq('vyro_id', vaype.id)
          .eq('voter_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('daily_vyro_votes').insert({
          vyro_id: vaype.id,
          voter_id: user.id,
          vote_type: voteType,
        });
        if (error) throw error;
      }
    } catch (e) {
      console.log('castDailyVote', e?.message, e);
      // rollback
      setDailyVoteMap(m => {
        const next = { ...m };
        if (prev) next[vaype.id] = prev;
        else delete next[vaype.id];
        return next;
      });
      try {
        const { data: votes } = await supabase.from('daily_vyro_votes')
          .select('vote_type').eq('vyro_id', vaype.id);
        const up = (votes || []).filter(v => v.vote_type === 'up').length;
        const down = (votes || []).filter(v => v.vote_type === 'down').length;
        const total = up + down;
        setDailyStatsMap(m => ({
          ...m,
          [vaype.id]: {
            up, down, total,
            upPct: total ? Math.round((up / total) * 100) : 0,
            downPct: total ? Math.round((down / total) * 100) : 0,
          },
        }));
      } catch (_) {}
      const msg = e?.message || 'Please try again.';
      if (msg.includes('relation') || msg.includes('does not exist')) {
        Alert.alert('Database not ready', 'Run the Daily VAYPE SQL in Supabase first (daily_vyro_votes table).');
      } else if (msg.includes('own Daily VAYPE') || msg.includes('Cannot vote')) {
        Alert.alert('Not allowed', 'You cannot vote on your own Daily VAYPE.');
      } else {
        Alert.alert('Vote failed', msg);
      }
    }
  };

  const pickDailyVaypeMedia = async () => {
    if (publishingDailyVaype) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Please allow VAYPE to access your photo library.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: false,
        quality: 0.85,
        videoMaxDuration: 120,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const asset = result.assets[0];
      const isVideo = asset.type === 'video' || asset.mimeType?.startsWith('video/');
      setDailyVaypeMedia({
        uri: asset.uri,
        type: isVideo ? 'video' : 'image',
        mimeType: asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
        fileName: asset.fileName || null,
      });
    } catch (error) {
      Alert.alert('Unable to select media', error.message || 'Please try again.');
    }
  };

  const toggleFollow = async targetUserId => {
    if (!user?.id || !targetUserId || targetUserId === user.id) return;
    if (followLoading[targetUserId]) return;

    const wasFollowing = followingIds.includes(targetUserId);
    setFollowLoading(current => ({ ...current, [targetUserId]: true }));
    setFollowingIds(current => wasFollowing
      ? current.filter(id => id !== targetUserId)
      : [...current, targetUserId]);

    try {
      const result = wasFollowing
        ? await supabase.from('follows').delete()
            .eq('follower_id', user.id).eq('following_id', targetUserId)
        : await supabase.from('follows').insert({
            follower_id: user.id, following_id: targetUserId,
          });

      if (result.error) throw result.error;
      if (!wasFollowing) await createNotification({ recipientId: targetUserId, type: 'follow', message: 'started following you' });
    } catch (error) {
      console.log('Follow error:', error.message);
      setFollowingIds(current => {
        if (wasFollowing) return current.includes(targetUserId)
          ? current : [...current, targetUserId];
        return current.filter(id => id !== targetUserId);
      });
      Alert.alert('Follow error', error.message);
    } finally {
      setFollowLoading(current => ({ ...current, [targetUserId]: false }));
    }
  };

  const enrichPostRows = useCallback(async (postList) => {
    if (!postList?.length) return [];
    const repostIds = postList.map(p => p.repost_of_id).filter(Boolean);
    let originalMap = {};

    if (repostIds.length) {
      const { data: originals, error: originalError } = await supabase
        .from('posts').select('*').in('id', [...new Set(repostIds)]);
      if (originalError) throw originalError;
      (originals || []).forEach(p => { originalMap[p.id] = p; });
    }

    const targetIds = [...new Set(postList.map(p => p.repost_of_id || p.id))];
    let likedIds = [];
    let bookmarkedIds = [];
    let likeCounts = {};
    let replyCounts = {};
    let repostCounts = {};
    let latestCommentMap = {};

    if (targetIds.length && user?.id) {
      const [likes, bookmarks, replyRows, repostRows, myLikes] = await Promise.all([
        supabase.from('likes').select('post_id').in('post_id', targetIds),
        supabase.from('bookmarks').select('post_id')
          .eq('user_id', user.id).in('post_id', targetIds),
        supabase.from('posts')
          .select('id,user_id,content,parent_post_id,created_at')
          .in('parent_post_id', targetIds).order('created_at', { ascending: true }),
        supabase.from('posts').select('repost_of_id').in('repost_of_id', targetIds),
        supabase.from('likes').select('post_id').eq('user_id', user.id).in('post_id', targetIds),
      ]);

      (likes.data || []).forEach(row => {
        likeCounts[row.post_id] = (likeCounts[row.post_id] || 0) + 1;
      });
      likedIds = (myLikes.data || []).map(row => row.post_id);
      bookmarkedIds = (bookmarks.data || []).map(row => row.post_id);

      (replyRows.data || []).forEach(row => {
        replyCounts[row.parent_post_id] = (replyCounts[row.parent_post_id] || 0) + 1;
        latestCommentMap[row.parent_post_id] = row;
      });

      (repostRows.data || []).forEach(row => {
        repostCounts[row.repost_of_id] = (repostCounts[row.repost_of_id] || 0) + 1;
      });
    }

    const allUserIds = [...new Set([
      ...postList.map(p => p.user_id),
      ...Object.values(originalMap).map(p => p.user_id),
      ...Object.values(latestCommentMap).map(p => p.user_id),
    ])];

    let profileMap = {};
    if (allUserIds.length) {
      const [{ data: profiles }, { data: subs }] = await Promise.all([
        supabase.from('profiles')
          .select('id, username, display_name, avatar_url').in('id', allUserIds),
        supabase.from('user_subscriptions')
          .select('user_id, plan, status, current_period_end').in('user_id', allUserIds),
      ]);
      const subMap = {};
      (subs || []).forEach(s => {
        if (s.status === 'active' && (s.plan === 'plus' || s.plan === 'pro')) {
          const stillValid = !s.current_period_end || new Date(s.current_period_end) > new Date();
          if (stillValid) subMap[s.user_id] = s.plan;
        }
      });
      (profiles || []).forEach(p => {
        profileMap[p.id] = { ...p, subscription_plan: subMap[p.id] || null };
      });
    }

    // Prefetch avatars once per enrich batch (cached in-memory + Image.prefetch)
    Object.values(profileMap).forEach(p => {
      if (p?.avatar_url) prefetchImageUri(p.avatar_url);
    });
    postList.forEach(p => {
      if (p?.media_url && p.media_type !== 'video') prefetchImageUri(p.media_url);
    });

    return postList.map(post => {
      const targetId = post.repost_of_id || post.id;
      const original = post.repost_of_id ? originalMap[post.repost_of_id] : null;
      const latestComment = latestCommentMap[targetId];

      return {
        ...post,
        author: profileMap[post.user_id] || {
          display_name: 'VAYPE User', username: 'user',
        },
        originalPost: original ? {
          ...original,
          author: profileMap[original.user_id] || {
            display_name: 'VAYPE User', username: 'user',
          },
        } : null,
        liked: likedIds.includes(targetId),
        bookmarked: bookmarkedIds.includes(targetId),
        likeCount: likeCounts[targetId] || 0,
        replyCount: replyCounts[targetId] || 0,
        repostCount: repostCounts[targetId] || 0,
        latestComment: latestComment ? {
          ...latestComment,
          author: profileMap[latestComment.user_id] || {
            display_name: 'VAYPE User', username: 'user',
          },
        } : null,
      };
    });
  }, [user?.id]);

  const loadFeed = useCallback(async (opts = {}) => {
    const { append = false, newerOnly = false } = opts;
    if (!user?.id) return;

    // Single-flight: never run two home-feed requests at once
    if (feedInFlightRef.current) return;
    if (append) {
      if (feedLoadingMoreRef.current || !feedHasMoreRef.current) return;
      feedLoadingMoreRef.current = true;
      setFeedLoadingMore(true);
    } else if (!newerOnly) {
      setLoading(true);
      feedRawOffsetRef.current = 0;
      feedCursorRef.current = null;
      feedHasMoreRef.current = true;
      setFeedHasMore(true);
    }
    // newerOnly: caller (refresh) owns the refreshing spinner

    feedInFlightRef.current = true;
    try {
      const fetchSize = FEED_PAGE_SIZE; // always 20 — never bulk-load the table
      // Lean column set (still enough for enrich + cards)
      const POST_COLS = 'id,user_id,content,media_url,media_type,parent_post_id,repost_of_id,community_id,created_at';

      let rawList = [];

      const runQuery = async (extraBuilder) => {
        let q = supabase.from('posts')
          .select(POST_COLS)
          .is('parent_post_id', null)
          .is('community_id', null)
          .order('created_at', { ascending: false })
          .limit(fetchSize);
        if (typeof extraBuilder === 'function') q = extraBuilder(q);
        let res = await q;
        if (res.error) {
          // Fallback if community_id filter / column set fails on older schemas
          let q2 = supabase.from('posts')
            .select('*')
            .is('parent_post_id', null)
            .order('created_at', { ascending: false })
            .limit(fetchSize);
          if (typeof extraBuilder === 'function') q2 = extraBuilder(q2);
          res = await q2;
          if (res.error) throw res.error;
        }
        return res.data || [];
      };

      if (newerOnly) {
        const newest = (feedPostsRef.current || [])[0];
        if (!newest?.created_at) {
          // Empty feed → full initial load
          feedInFlightRef.current = false;
          return loadFeed({ append: false });
        }
        rawList = await runQuery(q => q.gt('created_at', newest.created_at));
        const postList = (rawList || []).filter(p => !p.community_id && !p.community?.id);
        if (postList.length) {
          // Prefetch media/avatars for new rows only
          postList.forEach(p => {
            if (p.media_url && p.media_type !== 'video') prefetchImageUri(p.media_url);
          });
          const enriched = await enrichPostRows(postList);
          setPosts(current => {
            const seen = new Set(current.map(p => p.id));
            const fresh = enriched.filter(p => !seen.has(p.id));
            const next = [...fresh, ...current];
            postsLenRef.current = next.length;
            return next;
          });
        }
        return;
      }

      if (append && feedCursorRef.current?.created_at) {
        const cursorAt = feedCursorRef.current.created_at;
        rawList = await runQuery(q => q.lt('created_at', cursorAt));
      } else if (append) {
        // Fallback offset if cursor missing
        const from = feedRawOffsetRef.current;
        rawList = await runQuery(q => q.range(from, from + fetchSize - 1));
      } else {
        rawList = await runQuery(null);
      }

      // Advance cursors from the raw DB page (before client filters)
      feedRawOffsetRef.current = (append ? feedRawOffsetRef.current : 0) + (rawList || []).length;
      if ((rawList || []).length) {
        const last = rawList[rawList.length - 1];
        feedCursorRef.current = { created_at: last.created_at, id: last.id };
      }

      const postList = (rawList || []).filter(p => !p.community_id && !p.community?.id);
      const hasMore = (rawList || []).length >= fetchSize;
      feedHasMoreRef.current = hasMore;
      setFeedHasMore(hasMore);

      // Prefetch still images for this page (videos stay lazy)
      postList.forEach(p => {
        if (p.media_url && p.media_type !== 'video') prefetchImageUri(p.media_url);
      });

      const enriched = await enrichPostRows(postList);

      if (append) {
        setPosts(current => {
          const seen = new Set(current.map(p => p.id));
          const next = [
            ...current,
            ...enriched.filter(p => !seen.has(p.id) && !p.community_id && !p.community?.id),
          ];
          postsLenRef.current = next.length;
          return next;
        });
      } else {
        postsLenRef.current = enriched.length;
        feedReadyRef.current = true;
        setPosts(enriched);
      }
    } catch (error) {
      console.log('Feed error:', error.message);
      if (!append && !newerOnly) {
        postsLenRef.current = 0;
        feedRawOffsetRef.current = 0;
        feedCursorRef.current = null;
        setPosts([]);
      }
    } finally {
      feedInFlightRef.current = false;
      if (append) {
        feedLoadingMoreRef.current = false;
        setFeedLoadingMore(false);
      } else if (!newerOnly) {
        setLoading(false);
      }
    }
  }, [user?.id, enrichPostRows]);

  // Keep a synchronous view of the loaded feed so Realtime/polling can
  // distinguish genuinely new rows from posts already visible to the user.
  useEffect(() => {
    feedPostsRef.current = posts || [];
    const loadedIds = new Set((posts || []).map(post => String(post.id)));
    let removedPending = false;
    pendingFeedPostIdsRef.current.forEach(id => {
      if (loadedIds.has(String(id))) {
        pendingFeedPostIdsRef.current.delete(id);
        removedPending = true;
      }
    });
    if (removedPending) {
      setNewPostsAvailable(pendingFeedPostIdsRef.current.size);
    }
  }, [posts]);

  // Realtime is the fast path. A lightweight latest-post poll is the
  // fallback for Android browsers or sessions where Realtime is unavailable.
  useEffect(() => {
    if (!user?.id) {
      pendingFeedPostIdsRef.current.clear();
      setNewPostsAvailable(0);
      feedReadyRef.current = false;
      return undefined;
    }

    let active = true;
    let channel = null;

    const queueNewPost = row => {
      if (!active || !feedReadyRef.current || !row?.id) return;
      if (row.parent_post_id || row.community_id) return;

      const id = String(row.id);
      const alreadyLoaded = (feedPostsRef.current || []).some(
        post => String(post.id) === id
      );
      if (alreadyLoaded || pendingFeedPostIdsRef.current.has(id)) return;

      pendingFeedPostIdsRef.current.add(id);
      setNewPostsAvailable(pendingFeedPostIdsRef.current.size);
    };

    const checkLatestPosts = async () => {
      if (!active || !feedReadyRef.current || screenRef.current !== 'Home') return;

      try {
        let result = await supabase.from('posts')
          .select('id,parent_post_id,community_id')
          .is('parent_post_id', null)
          .is('community_id', null)
          .order('created_at', { ascending: false })
          .limit(20);

        // Compatibility fallback for projects where community_id is absent.
        if (result.error) {
          result = await supabase.from('posts')
            .select('id,parent_post_id')
            .is('parent_post_id', null)
            .order('created_at', { ascending: false })
            .limit(20);
        }
        if (result.error) throw result.error;
        (result.data || []).forEach(queueNewPost);
      } catch (error) {
        console.log('Home new-post check:', error?.message);
      }
    };

    try {
      channel = supabase
        .channel(`home-posts-live-${user.id}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'posts' },
          payload => queueNewPost(payload?.new)
        )
        .subscribe(status => {
          console.log('home posts realtime status', status);
        });
    } catch (error) {
      console.log('Home posts realtime:', error?.message);
    }

    const poll = setInterval(checkLatestPosts, 12000);
    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        checkLatestPosts();
      }
    };
    try {
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibilityChange);
      }
    } catch (_) {}

    return () => {
      active = false;
      clearInterval(poll);
      try {
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', onVisibilityChange);
        }
      } catch (_) {}
      try {
        if (channel) supabase.removeChannel(channel);
      } catch (_) {}
    };
  }, [user?.id]);

  const showNewPosts = async () => {
    if (newPostsAvailable <= 0 || loading || refreshing) return;
    pendingFeedPostIdsRef.current.clear();
    setNewPostsAvailable(0);
    try {
      scrollRef.current?.scrollTo?.({ y: 0, animated: true });
    } catch (_) {}
    await loadFeed({ append: false });
  };

  const loadProfileTimeline = useCallback(async (kind = 'Posts', opts = {}) => {
    const { append = false } = opts;
    if (!user?.id) return;

    if (append) {
      if (profileLoadingMoreRef.current) return;
      if (kind === 'Reposts' && !profileRepostsHasMoreRef.current) return;
      if (kind !== 'Reposts' && !profilePostsHasMoreRef.current) return;
      profileLoadingMoreRef.current = true;
      setProfilePostsLoadingMore(true);
    } else {
      setProfilePostsLoading(true);
      if (kind === 'Reposts') {
        profileRepostsHasMoreRef.current = true;
        setProfileRepostsHasMore(true);
        profileRepostsRawOffsetRef.current = 0;
      } else {
        profilePostsHasMoreRef.current = true;
        setProfilePostsHasMore(true);
        profilePostsRawOffsetRef.current = 0;
      }
    }

    try {
      const rawOffset = append
        ? (kind === 'Reposts' ? profileRepostsRawOffsetRef.current : profilePostsRawOffsetRef.current)
        : 0;
      // Modest over-fetch so posts vs pure-reposts still fills ~one page without huge queries
      const windowSize = FEED_PAGE_SIZE * 2;
      let data = null;
      {
        const primary = await supabase.from('posts')
          .select('id,user_id,content,media_url,media_type,parent_post_id,repost_of_id,community_id,created_at')
          .eq('user_id', user.id)
          .is('parent_post_id', null)
          .order('created_at', { ascending: false })
          .range(rawOffset, rawOffset + windowSize - 1);
        if (primary.error) {
          const retry = await supabase.from('posts')
            .select('*')
            .eq('user_id', user.id)
            .is('parent_post_id', null)
            .order('created_at', { ascending: false })
            .range(rawOffset, rawOffset + windowSize - 1);
          if (retry.error) throw retry.error;
          data = retry.data;
        } else {
          data = primary.data;
        }
      }

      const rawLen = (data || []).length;
      if (kind === 'Reposts') profileRepostsRawOffsetRef.current = rawOffset + rawLen;
      else profilePostsRawOffsetRef.current = rawOffset + rawLen;

      // Exclude community posts — they only live in Communities (side nav)
      const allRows = (data || []).filter(p => !p.community_id && !p.community?.id);
      const purePosts = allRows.filter(p => !p.repost_of_id || Boolean((p.content || '').trim()));
      const pureReposts = allRows.filter(p => p.repost_of_id && !Boolean((p.content || '').trim()));
      const source = kind === 'Reposts' ? pureReposts : purePosts;
      const hasMore = rawLen >= windowSize;

      if (kind === 'Reposts') {
        profileRepostsHasMoreRef.current = hasMore;
        setProfileRepostsHasMore(hasMore);
      } else {
        profilePostsHasMoreRef.current = hasMore;
        setProfilePostsHasMore(hasMore);
      }

      const enriched = await enrichPostRows(source);
      if (kind === 'Reposts') {
        if (append) {
          setProfileOwnReposts(current => {
            const seen = new Set(current.map(p => p.id));
            const next = [...current, ...enriched.filter(p => !seen.has(p.id))];
            if (next.length === current.length && !hasMore) {
              profileRepostsHasMoreRef.current = false;
              setProfileRepostsHasMore(false);
            }
            profileOwnRepostsLenRef.current = next.length;
            return next;
          });
        } else {
          profileOwnRepostsLenRef.current = enriched.length;
          setProfileOwnReposts(enriched);
        }
      } else if (append) {
        setProfileOwnPosts(current => {
          const seen = new Set(current.map(p => p.id));
          const next = [...current, ...enriched.filter(p => !seen.has(p.id))];
          if (next.length === current.length && !hasMore) {
            profilePostsHasMoreRef.current = false;
            setProfilePostsHasMore(false);
          }
          profileOwnPostsLenRef.current = next.length;
          return next;
        });
      } else {
        profileOwnPostsLenRef.current = enriched.length;
        setProfileOwnPosts(enriched);
      }
    } catch (error) {
      console.log('Profile timeline error:', error.message);
      if (!append) {
        if (kind === 'Reposts') {
          profileOwnRepostsLenRef.current = 0;
          profileRepostsRawOffsetRef.current = 0;
          profileRepostsHasMoreRef.current = false;
          setProfileOwnReposts([]);
          setProfileRepostsHasMore(false);
        } else {
          profileOwnPostsLenRef.current = 0;
          profilePostsRawOffsetRef.current = 0;
          profilePostsHasMoreRef.current = false;
          setProfileOwnPosts([]);
          setProfilePostsHasMore(false);
        }
      }
    } finally {
      if (append) {
        profileLoadingMoreRef.current = false;
        setProfilePostsLoadingMore(false);
      } else {
        setProfilePostsLoading(false);
      }
    }
  }, [user?.id, enrichPostRows]);

  const loadTrendingHashtags = useCallback(async () => {
    try {
      const { data } = await supabase.from('posts')
        .select('content')
        .is('parent_post_id', null)
        .order('created_at', { ascending: false })
        .limit(40);
      const counts = {};
      (data || []).forEach(row => {
        const matches = String(row.content || '').match(/#[\w\u0600-\u06FF]+/g) || [];
        matches.forEach(tag => {
          const key = tag.toLowerCase();
          counts[key] = (counts[key] || 0) + 1;
        });
      });
      const ranked = Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 25)
        .map(([tag]) => tag);
      // Always seed a few useful defaults
      const seeds = ['#VAYPE', '#DailyVAYPE', '#News', '#Crypto', '#Sports', '#Tech', '#Music'];
      const merged = [...ranked];
      seeds.forEach(s => {
        if (!merged.some(t => t.toLowerCase() === s.toLowerCase())) merged.push(s.toLowerCase());
      });
      setTrendingHashtags(merged.slice(0, 20));
    } catch (e) {
      setTrendingHashtags(['#vaype', '#dailyvaype', '#news', '#crypto', '#sports', '#tech']);
    }
  }, []);

  const updateComposerText = useCallback((text) => {
    setComposer(text);
    // Active hashtag fragment after the last '#'
    const match = text.match(/(^|\s)#([\w\u0600-\u06FF]*)$/);
    if (!match) {
      setHashtagSuggestions([]);
      return;
    }
    const partial = (match[2] || '').toLowerCase();
    const filtered = trendingHashtags
      .filter(tag => {
        const bare = tag.replace(/^#/, '').toLowerCase();
        return !partial || bare.startsWith(partial);
      })
      .slice(0, 8);
    setHashtagSuggestions(filtered);
  }, [trendingHashtags]);

  const insertHashtagSuggestion = useCallback((tag) => {
    const clean = tag.startsWith('#') ? tag : `#${tag}`;
    setComposer(prev => {
      const replaced = prev.replace(/(^|\s)#[\w\u0600-\u06FF]*$/, `$1${clean} `);
      return replaced === prev ? `${prev}${prev.endsWith(' ') || !prev ? '' : ' '}${clean} ` : replaced;
    });
    setHashtagSuggestions([]);
  }, []);

  const patchPostInLists = useCallback((targetId, updater) => {
    const matchId = (p) => {
      if (!p) return false;
      const tid = String(targetId);
      return String(p.id) === tid
        || String(p.repost_of_id || '') === tid
        || String(p.originalPost?.id || '') === tid;
    };
    const apply = list => (list || []).map(p => {
      if (!matchId(p)) return p;
      let next = updater(p);
      // Keep nested original in sync when engagement targets the original
      if (p.originalPost && String(p.originalPost.id) === String(targetId)) {
        next = { ...next, originalPost: updater(p.originalPost) };
      }
      return next;
    });
    setPosts(apply);
    setBookmarkedPosts(apply);
    setPublicPosts(apply);
    setExploreTopicPosts(apply);
    setSearchPosts(apply);
    setProfileOwnPosts(apply);
    setProfileOwnReposts(apply);
    setCommunityPosts(apply);
    setCommunityDetailPosts(apply);
    setSelectedPost(current =>
      current && matchId(current) ? apply([current])[0] : current
    );
  }, []);

  // Local engagement for community posts (works even when post id is local-*)
  const readCommunityEngagement = useCallback((kind) => {
    try {
      if (typeof localStorage === 'undefined' || !user?.id) return [];
      const raw = localStorage.getItem(`vaype_c_eng_${kind}_${user.id}`);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }, [user?.id]);

  const writeCommunityEngagement = useCallback((kind, list) => {
    try {
      if (typeof localStorage === 'undefined' || !user?.id) return;
      localStorage.setItem(`vaype_c_eng_${kind}_${user.id}`, JSON.stringify(list || []));
    } catch (_) {}
  }, [user?.id]);

  const isCommunityPost = (post) => Boolean(post?.community_id || post?.community?.id);

  const loadBookmarks = useCallback(async () => {
    if (!user?.id) return;

    try {
      const { data: savedRows, error: savedError } = await supabase
        .from('bookmarks').select('post_id').eq('user_id', user.id);
      if (savedError) throw savedError;

      const savedIds = (savedRows || []).map(row => row.post_id);
      if (!savedIds.length) {
        setBookmarkedPosts([]);
        return;
      }

      const { data: savedData, error: postsError } = await supabase
        .from('posts').select('*').in('id', savedIds)
        .is('parent_post_id', null).order('created_at', { ascending: false });
      if (postsError) throw postsError;

      const savedList = savedData || [];
      if (!savedList.length) {
        setBookmarkedPosts([]);
        return;
      }

      const ids = savedList.map(post => post.id);
      const authorIds = [...new Set(savedList.map(post => post.user_id))];

      const [profilesResult, likesResult, myLikesResult, repliesResult, repostsResult] =
        await Promise.all([
          supabase.from('profiles').select('id,username,display_name,avatar_url')
            .in('id', authorIds),
          supabase.from('likes').select('post_id').in('post_id', ids),
          supabase.from('likes').select('post_id').eq('user_id', user.id).in('post_id', ids),
          supabase.from('posts').select('id,user_id,content,parent_post_id,created_at')
            .in('parent_post_id', ids).order('created_at', { ascending: true }),
          supabase.from('posts').select('repost_of_id').in('repost_of_id', ids),
        ]);

      const profileMap = {};
      (profilesResult.data || []).forEach(p => { profileMap[p.id] = p; });

      const likeCounts = {};
      (likesResult.data || []).forEach(row => {
        likeCounts[row.post_id] = (likeCounts[row.post_id] || 0) + 1;
      });

      const likedIds = (myLikesResult.data || []).map(row => row.post_id);
      const replyCounts = {};
      const latestCommentMap = {};

      (repliesResult.data || []).forEach(row => {
        replyCounts[row.parent_post_id] = (replyCounts[row.parent_post_id] || 0) + 1;
        latestCommentMap[row.parent_post_id] = row;
      });

      const commentAuthorIds = [...new Set(
        Object.values(latestCommentMap).map(row => row.user_id)
      )];

      if (commentAuthorIds.length) {
        const { data: commentProfiles } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url').in('id', commentAuthorIds);
        (commentProfiles || []).forEach(p => { profileMap[p.id] = p; });
      }

      const repostCounts = {};
      (repostsResult.data || []).forEach(row => {
        repostCounts[row.repost_of_id] = (repostCounts[row.repost_of_id] || 0) + 1;
      });

      setBookmarkedPosts(savedList.map(post => {
        const latestComment = latestCommentMap[post.id];
        return {
          ...post,
          author: profileMap[post.user_id] || {
            display_name: 'VAYPE User', username: 'user',
          },
          originalPost: null,
          liked: likedIds.includes(post.id),
          bookmarked: true,
          likeCount: likeCounts[post.id] || 0,
          replyCount: replyCounts[post.id] || 0,
          repostCount: repostCounts[post.id] || 0,
          latestComment: latestComment ? {
            ...latestComment,
            author: profileMap[latestComment.user_id] || {
              display_name: 'VAYPE User', username: 'user',
            },
          } : null,
        };
      }));
    } catch (error) {
      console.log('Bookmarks error:', error.message);
    }
  }, [user?.id]);

  // ========== LONG READS DATA ==========
  const estimateReadMinutes = (text) => {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 200));
  };

  const enrichArticles = useCallback(async (rows) => {
    if (!rows?.length) return [];
    const uids = [...new Set(rows.map(r => r.user_id).filter(Boolean))];
    const ids = rows.map(r => r.id);
    let profileMap = {};
    if (uids.length) {
      const { data: profiles } = await supabase.from('profiles')
        .select('id,username,display_name,avatar_url').in('id', uids);
      const __subMap = await fetchSubscriptionPlans((profiles || []).map(p => p.id));
      (profiles || []).forEach(p => { profileMap[p.id] = { ...p, subscription_plan: __subMap[p.id] || null }; });
    }
    let likeCounts = {};
    let likedSet = new Set();
    let bookmarkSet = new Set();
    let commentCounts = {};
    try {
      if (ids.length && user?.id) {
        const [likesRes, myLikesRes, bmRes, commentsRes] = await Promise.all([
          supabase.from('article_likes').select('article_id').in('article_id', ids),
          supabase.from('article_likes').select('article_id').eq('user_id', user.id).in('article_id', ids),
          supabase.from('article_bookmarks').select('article_id').eq('user_id', user.id).in('article_id', ids),
          supabase.from('article_comments').select('article_id').in('article_id', ids),
        ]);
        (likesRes.data || []).forEach(r => {
          likeCounts[r.article_id] = (likeCounts[r.article_id] || 0) + 1;
        });
        (myLikesRes.data || []).forEach(r => likedSet.add(r.article_id));
        (bmRes.data || []).forEach(r => bookmarkSet.add(r.article_id));
        (commentsRes.data || []).forEach(r => {
          commentCounts[r.article_id] = (commentCounts[r.article_id] || 0) + 1;
        });
        setArticleLikedIds([...likedSet]);
        setArticleBookmarkedIds([...bookmarkSet]);
      }
    } catch (e) {
      // engagement tables optional
    }
    let localLiked = [];
    let localBm = [];
    try {
      if (typeof localStorage !== 'undefined' && user?.id) {
        const lr = localStorage.getItem(`vaype_article_likes_${user.id}`);
        const br = localStorage.getItem(`vaype_article_bookmarks_${user.id}`);
        localLiked = lr ? JSON.parse(lr) : [];
        localBm = br ? JSON.parse(br) : [];
        if (!Array.isArray(localLiked)) localLiked = [];
        if (!Array.isArray(localBm)) localBm = [];
      }
    } catch (_) {}
    return rows.map(r => {
      const id = String(r.id);
      const liked = likedSet.has(r.id) || likedSet.has(id) || localLiked.map(String).includes(id);
      const bookmarked = bookmarkSet.has(r.id) || bookmarkSet.has(id) || localBm.map(String).includes(id);
      return {
        ...r,
        author: profileMap[r.user_id] || {
          display_name: 'VAYPE User', username: 'user', avatar_url: null,
        },
        likeCount: likeCounts[r.id] || r.like_count || 0,
        commentCount: commentCounts[r.id] || 0,
        liked,
        bookmarked,
        readMinutes: r.read_minutes || estimateReadMinutes(r.body || r.excerpt),
      };
    });
  }, [user?.id]);

  const loadLongReads = useCallback(async (tab = longReadsTab, opts = {}) => {
    const append = Boolean(opts.append);
    if (!user?.id) return;
    if (append) {
      if (!longReadsHasMoreRef.current || longReadsLoadingMoreRef.current) return;
      longReadsLoadingMoreRef.current = true;
      setLongReadsLoadingMore(true);
    } else {
      setLongReadsLoading(true);
      setLongReadsCaughtUp(false);
      longReadsLenRef.current = 0;
      longReadsHasMoreRef.current = true;
      setLongReadsHasMore(true);
    }
    try {
      const offset = append ? longReadsLenRef.current : 0;
      let q = supabase.from('articles').select('*')
        .eq('status', 'published')
        .order('created_at', { ascending: false })
        .range(offset, offset + LONG_READS_PAGE - 1);

      if (tab === 'Following' && followingIds.length) {
        q = q.in('user_id', followingIds);
      } else if (tab === 'Following') {
        setLongReadsArticles([]);
        setLongReadsHasMore(false);
        longReadsHasMoreRef.current = false;
        setLongReadsCaughtUp(true);
        return;
      } else if (tab === 'Popular') {
        q = supabase.from('articles').select('*')
          .eq('status', 'published')
          .order('like_count', { ascending: false })
          .order('created_at', { ascending: false })
          .range(offset, offset + LONG_READS_PAGE - 1);
      } else if (tab === 'Bookmarks') {
        let ids = [];
        try {
          const { data: bm } = await supabase.from('article_bookmarks')
            .select('article_id').eq('user_id', user.id);
          ids = (bm || []).map(r => String(r.article_id));
        } catch (_) {}
        // Merge local bookmarks
        try {
          if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(`vaype_article_bookmarks_${user.id}`);
            const localIds = raw ? JSON.parse(raw) : [];
            if (Array.isArray(localIds)) ids = [...new Set([...ids, ...localIds.map(String)])];
          }
        } catch (_) {}
        if (!ids.length) {
          setLongReadsArticles([]);
          setLongReadsHasMore(false);
          longReadsHasMoreRef.current = false;
          setLongReadsCaughtUp(true);
          return;
        }
        // Local-only bookmarked articles
        let localArticles = [];
        try {
          if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(`vaype_local_articles_${user.id}`);
            const all = raw ? JSON.parse(raw) : [];
            localArticles = (Array.isArray(all) ? all : [])
              .filter(a => ids.includes(String(a.id)))
              .map(a => ({
                ...a,
                bookmarked: true,
                author: a.author || {
                  display_name: profile?.display_name || 'VAYPE User',
                  username: profile?.username || 'user',
                  avatar_url: profile?.avatar_url || null,
                },
              }));
          }
        } catch (_) {}
        const cloudIds = ids.filter(id => !String(id).startsWith('local-') && !String(id).startsWith('tmp-'));
        if (!cloudIds.length) {
          setLongReadsArticles(localArticles);
          setLongReadsHasMore(false);
          longReadsHasMoreRef.current = false;
          setLongReadsCaughtUp(true);
          return;
        }
        q = supabase.from('articles').select('*')
          .in('id', cloudIds)
          .eq('status', 'published')
          .order('created_at', { ascending: false })
          .range(offset, offset + LONG_READS_PAGE - 1);
        // After fetch we'll merge localArticles in success path via existing merge;
        // stash on function scope via temporary property
        loadLongReads._localBookmarks = localArticles;
      }

      const { data, error } = await q;
      if (error) throw error;
      const rows = data || [];
      const enriched = await enrichArticles(rows);
      // Merge local bookmarks if present
      if (!append && tab === 'Bookmarks' && Array.isArray(loadLongReads._localBookmarks)) {
        const localBm = loadLongReads._localBookmarks;
        loadLongReads._localBookmarks = null;
        const map = new Map();
        [...localBm, ...enriched].forEach(a => { if (a?.id) map.set(String(a.id), { ...a, bookmarked: true }); });
        const mergedBm = [...map.values()];
        longReadsLenRef.current = mergedBm.length;
        setLongReadsArticles(mergedBm);
        setLongReadsHasMore(false);
        longReadsHasMoreRef.current = false;
        setLongReadsCaughtUp(true);
        return;
      }
      // Merge locally saved published articles + reposted articles into For You / Popular
      let merged = enriched;
      if (!append && (tab === 'For You' || tab === 'Popular')) {
        try {
          let localPub = [];
          let localReposts = [];
          if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(`vaype_local_articles_${user.id}`);
            const local = raw ? JSON.parse(raw) : [];
            localPub = (Array.isArray(local) ? local : [])
              .filter(a => a.status === 'published' && a.user_id === user.id)
              .map(a => ({
                ...a,
                author: a.author || {
                  display_name: profile?.display_name || 'VAYPE User',
                  username: profile?.username || 'user',
                  avatar_url: profile?.avatar_url || null,
                },
                likeCount: a.likeCount || a.like_count || 0,
                commentCount: a.commentCount || 0,
                readMinutes: a.readMinutes || a.read_minutes || estimateReadMinutes(a.body),
              }));
            const rawReposts = localStorage.getItem(`vaype_article_reposts_${user.id}`);
            const repostList = rawReposts ? JSON.parse(rawReposts) : [];
            localReposts = (Array.isArray(repostList) ? repostList : []).map(a => ({
              ...a,
              reposted: true,
              status: 'published',
              author: a.author || {
                display_name: 'VAYPE User',
                username: 'user',
                avatar_url: null,
              },
              likeCount: a.likeCount || a.like_count || 0,
              commentCount: a.commentCount || 0,
              readMinutes: a.readMinutes || a.read_minutes || estimateReadMinutes(a.body),
            }));
          }
          const map = new Map();
          // Enriched first, then overwrite/boost with local + put reposts on top via sort
          [...enriched, ...localPub, ...localReposts].forEach(a => {
            if (!a?.id) return;
            const prev = map.get(String(a.id));
            map.set(String(a.id), {
              ...(prev || {}),
              ...a,
              reposted: Boolean(prev?.reposted || a.reposted),
            });
          });
          merged = [...map.values()].sort((a, b) => {
            // Reposted by me first (by reposted_at), then newest
            const ar = a.reposted && a.reposted_at ? new Date(a.reposted_at).getTime() : 0;
            const br = b.reposted && b.reposted_at ? new Date(b.reposted_at).getTime() : 0;
            if (ar !== br) return br - ar;
            return new Date(b.created_at || 0) - new Date(a.created_at || 0);
          });
        } catch (_) {}
      }
      // Always surface my reposts on For You (ref is sync — wins over race with repostArticle)
      if (!append && tab === 'For You') {
        try {
          const fromRef = repostedArticlesRef.current || [];
          let fromStorage = [];
          try {
            if (typeof localStorage !== 'undefined') {
              const raw = localStorage.getItem(`vaype_article_reposts_${user.id}`);
              const list = raw ? JSON.parse(raw) : [];
              if (Array.isArray(list)) fromStorage = list;
            }
          } catch (_) {}
          const map = new Map();
          (merged || []).forEach(a => { if (a?.id != null) map.set(String(a.id), a); });
          [...fromStorage, ...fromRef].forEach(a => {
            if (a?.id == null) return;
            const id = String(a.id);
            const prev = map.get(id);
            map.set(id, { ...(prev || {}), ...a, reposted: true, status: 'published' });
          });
          merged = [...map.values()].sort((a, b) => {
            const ar = a.reposted && a.reposted_at ? new Date(a.reposted_at).getTime() : 0;
            const br = b.reposted && b.reposted_at ? new Date(b.reposted_at).getTime() : 0;
            if (ar !== br) return br - ar;
            return new Date(b.created_at || 0) - new Date(a.created_at || 0);
          });
        } catch (_) {}
      }

      const hasMore = rows.length >= LONG_READS_PAGE;
      longReadsHasMoreRef.current = hasMore;
      setLongReadsHasMore(hasMore);
      if (!hasMore) setLongReadsCaughtUp(true);

      if (append) {
        try {
          const uids = [...new Set((merged || []).map(a => a.user_id || a.author?.id).filter(Boolean))];
          if (uids.length) {
            const planMap = await fetchSubscriptionPlans(uids);
            merged = (merged || []).map(a => {
              const uid = a.user_id || a.author?.id;
              const plan = planMap[uid] || a.author?.subscription_plan || null;
              return { ...a, author: { ...(a.author || {}), subscription_plan: plan } };
            });
          }
        } catch (_) {}
        setLongReadsArticles(prev => {
          const seen = new Set(prev.map(a => String(a.id)));
          const next = [...prev, ...merged.filter(a => !seen.has(String(a.id)))];
          longReadsLenRef.current = next.length;
          return next;
        });
      } else {
        // Attach Plus/Pro badges for article authors
        try {
          const uids = [...new Set((merged || []).map(a => a.user_id || a.author?.id).filter(Boolean))];
          if (uids.length) {
            const planMap = await fetchSubscriptionPlans(uids);
            merged = (merged || []).map(a => {
              const uid = a.user_id || a.author?.id;
              const plan = planMap[uid] || a.author?.subscription_plan || null;
              return {
                ...a,
                author: { ...(a.author || {}), subscription_plan: plan },
              };
            });
          }
        } catch (_) {}
        longReadsLenRef.current = merged.length;
        setLongReadsArticles(merged);
        if (!merged.length) setLongReadsCaughtUp(true);
      }
    } catch (e) {
      console.log('loadLongReads', e?.message);
      // Local published + reposted articles fallback
      if (!append) {
        let localPub = [];
        let localReposts = [];
        try {
          if (typeof localStorage !== 'undefined') {
            const raw = localStorage.getItem(`vaype_local_articles_${user.id}`);
            const local = raw ? JSON.parse(raw) : [];
            localPub = (Array.isArray(local) ? local : [])
              .filter(a => a.status === 'published')
              .map(a => ({
                ...a,
                author: a.author || {
                  display_name: profile?.display_name || 'VAYPE User',
                  username: profile?.username || 'user',
                  avatar_url: profile?.avatar_url || null,
                },
                likeCount: a.likeCount || a.like_count || 0,
                commentCount: a.commentCount || 0,
                readMinutes: a.readMinutes || a.read_minutes || estimateReadMinutes(a.body),
              }));
            const rawReposts = localStorage.getItem(`vaype_article_reposts_${user.id}`);
            const rl = rawReposts ? JSON.parse(rawReposts) : [];
            localReposts = (Array.isArray(rl) ? rl : []).map(a => ({ ...a, reposted: true, status: 'published' }));
          }
        } catch (_) {}
        const map = new Map();
        [...localPub, ...localReposts].forEach(a => {
          if (a?.id != null) map.set(String(a.id), a);
        });
        const fallback = [...map.values()].sort((a, b) => {
          const ar = a.reposted && a.reposted_at ? new Date(a.reposted_at).getTime() : 0;
          const br = b.reposted && b.reposted_at ? new Date(b.reposted_at).getTime() : 0;
          if (ar !== br) return br - ar;
          return new Date(b.created_at || 0) - new Date(a.created_at || 0);
        });
        setLongReadsArticles(fallback);
        setLongReadsHasMore(false);
        longReadsHasMoreRef.current = false;
        setLongReadsCaughtUp(true);
      }
    } finally {
      setLongReadsLoading(false);
      setLongReadsLoadingMore(false);
      longReadsLoadingMoreRef.current = false;
    }
  }, [user?.id, longReadsTab, followingIds, enrichArticles]);

  // Local persistence so drafts/publishes work even before Supabase tables exist
  const localArticlesKey = useCallback(() => (
    user?.id ? `vaype_local_articles_${user.id}` : 'vaype_local_articles'
  ), [user?.id]);

  const readLocalArticles = useCallback(() => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(localArticlesKey());
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }, [localArticlesKey]);

  const writeLocalArticles = useCallback((list) => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(localArticlesKey(), JSON.stringify(list || []));
    } catch (_) {}
  }, [localArticlesKey]);

  const mergeArticleLists = (remote = [], local = []) => {
    const map = new Map();
    [...local, ...remote].forEach(a => {
      if (!a?.id) return;
      const prev = map.get(a.id);
      if (!prev) {
        map.set(a.id, a);
        return;
      }
      const prevT = new Date(prev.updated_at || prev.created_at || 0).getTime();
      const nextT = new Date(a.updated_at || a.created_at || 0).getTime();
      if (nextT >= prevT) map.set(a.id, { ...prev, ...a });
    });
    return [...map.values()].sort((a, b) => (
      new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0)
    ));
  };

  const withAuthor = useCallback((article) => ({
    ...article,
    author: article.author || {
      display_name: profile?.display_name || 'VAYPE User',
      username: profile?.username || 'user',
      avatar_url: profile?.avatar_url || null,
    },
    likeCount: article.likeCount || article.like_count || 0,
    commentCount: article.commentCount || 0,
    liked: Boolean(article.liked),
    bookmarked: Boolean(article.bookmarked),
    readMinutes: article.readMinutes || article.read_minutes || estimateReadMinutes(article.body),
  }), [profile]);

  const loadArticleDrafts = useCallback(async () => {
    if (!user?.id) return;
    const local = readLocalArticles().filter(a => a.status === 'draft' && a.user_id === user.id);
    try {
      const { data, error } = await supabase.from('articles')
        .select('*').eq('user_id', user.id).eq('status', 'draft')
        .order('updated_at', { ascending: false }).limit(40);
      if (error) throw error;
      const merged = mergeArticleLists(data || [], local).map(withAuthor);
      setArticleDrafts(merged);
    } catch (e) {
      console.log('loadArticleDrafts', e?.message);
      setArticleDrafts(local.map(withAuthor));
    }
  }, [user?.id, readLocalArticles, withAuthor]);

  const loadProfileArticles = useCallback(async (targetUserId) => {
    if (!targetUserId) {
      setProfileArticles([]);
      return;
    }
    const localAll = readLocalArticles().filter(a => a.user_id === targetUserId);
    const local = targetUserId === user?.id
      ? localAll
      : localAll.filter(a => a.status === 'published');
    try {
      let q = supabase.from('articles').select('*')
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false })
        .limit(40);
      // Own profile: show drafts + published; others: published only
      if (targetUserId !== user?.id) {
        q = q.eq('status', 'published');
      }
      const { data, error } = await q;
      if (error) throw error;
      const enriched = await enrichArticles(data || []);
      const merged = mergeArticleLists(enriched, local.map(withAuthor));
      setProfileArticles(merged);
    } catch (e) {
      console.log('loadProfileArticles', e?.message);
      setProfileArticles(local.map(withAuthor));
    }
  }, [user?.id, enrichArticles, readLocalArticles, withAuthor]);

  const openLongReads = () => {
    setLongReadsTab('For You');
    setScreen('LongReads');
    loadLongReads('For You');
    loadArticleDrafts();
  };

  const openDrafts = () => {
    loadArticleDrafts();
    setScreen('ArticleDrafts');
  };

  // ---------- VAYPE FUND helpers (same local pattern as Long Reads) ----------
  const fundLocalKey = useCallback(() => (
    user?.id ? `vaype_local_fund_${user.id}` : 'vaype_local_fund'
  ), [user?.id]);
  const fundLocalKeyLegacy = useCallback(() => (
    user?.id ? `vyro_local_fund_${user.id}` : 'vyro_local_fund'
  ), [user?.id]);

  const readFundCampaignsLocal = useCallback(() => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const map = new Map();
      // Prefer new key, also pull legacy VYRO key so covers/campaigns survive rebrand
      [fundLocalKey(), fundLocalKeyLegacy()].forEach(k => {
        try {
          const raw = localStorage.getItem(k);
          if (!raw) return;
          const parsed = JSON.parse(raw);
          if (!Array.isArray(parsed)) return;
          parsed.forEach(c => {
            if (!c?.id) return;
            const prev = map.get(String(c.id));
            if (!prev) map.set(String(c.id), c);
            else {
              // Keep cover_url if either side has it
              map.set(String(c.id), {
                ...prev,
                ...c,
                cover_url: c.cover_url || prev.cover_url || null,
              });
            }
          });
        } catch (_) {}
      });
      return [...map.values()];
    } catch (_) {
      return [];
    }
  }, [fundLocalKey, fundLocalKeyLegacy]);

  const writeFundCampaignsLocal = useCallback((list) => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(fundLocalKey(), JSON.stringify(list || []));
      // Mirror published campaigns to a global key so Featured shows every creator on this device
      const published = (list || []).filter(c => c.status === 'published');
      const all = [];
      ['vaype_fund_published_global', 'vyro_fund_published_global'].forEach(gk => {
        try {
          const globalRaw = localStorage.getItem(gk);
          const globalList = globalRaw ? JSON.parse(globalRaw) : [];
          if (Array.isArray(globalList)) all.push(...globalList);
        } catch (_) {}
      });
      all.push(...published);
      // Drop ids that this user unpublished/drafted
      const draftIds = new Set(
        (list || []).filter(c => c.status === 'draft' && c?.user_id === user?.id).map(c => String(c.id))
      );
      const filtered = all.filter(c => c?.id && !draftIds.has(String(c.id)));
      // Content-dedupe: same user+type+title+created minute → one card (prefer cloud UUID)
      const contentKey = (c) => `${String(c.user_id || '')}|${String(c.type || '')}|${String(c.title || '').trim().toLowerCase()}|${String(c.created_at || '').slice(0, 16)}`;
      const score = (x) => {
        const id = String(x?.id || '');
        let s = 0;
        if (id && !id.startsWith('local-') && !id.startsWith('tmp-') && !id.startsWith('demo-')) s += 100;
        if (x?.cover_url) s += 10;
        if (x?.author?.display_name) s += 2;
        return s;
      };
      const byContent = new Map();
      filtered.forEach(c => {
        if (!c?.id) return;
        const ck = contentKey(c);
        const prev = byContent.get(ck);
        if (!prev) byContent.set(ck, c);
        else {
          const winner = score(c) >= score(prev)
            ? { ...prev, ...c, cover_url: c.cover_url || prev.cover_url || null }
            : { ...c, ...prev, cover_url: prev.cover_url || c.cover_url || null };
          byContent.set(ck, winner);
        }
      });
      localStorage.setItem('vaype_fund_published_global', JSON.stringify([...byContent.values()]));
      try { localStorage.removeItem('vyro_fund_published_global'); } catch (_) {}
    } catch (_) {}
  }, [fundLocalKey, user?.id]);

  const readGlobalPublishedFund = useCallback(() => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const list = [];
      const pushAll = (arr) => {
        if (!Array.isArray(arr)) return;
        arr.forEach(c => {
          if (c?.id && c.status === 'published') list.push(c);
        });
      };
      // Global mirrors (new + legacy brand keys)
      ['vaype_fund_published_global', 'vyro_fund_published_global'].forEach(gk => {
        try {
          const raw = localStorage.getItem(gk);
          pushAll(raw ? JSON.parse(raw) : []);
        } catch (_) {}
      });
      // Scan every account's local fund store on this device (new + legacy)
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k || !(k.startsWith('vaype_local_fund') || k.startsWith('vyro_local_fund'))) continue;
          try {
            pushAll(JSON.parse(localStorage.getItem(k) || '[]'));
          } catch (_) {}
        }
      } catch (_) {}
      // Content-dedupe (same campaign under local-id + cloud uuid)
      const contentKey = (c) => `${String(c.user_id || '')}|${String(c.type || '')}|${String(c.title || '').trim().toLowerCase()}|${String(c.created_at || '').slice(0, 16)}`;
      const score = (x) => {
        const id = String(x?.id || '');
        let s = 0;
        if (id && !id.startsWith('local-') && !id.startsWith('tmp-') && !id.startsWith('demo-')) s += 100;
        if (x?.cover_url) s += 10;
        if (x?.author?.display_name) s += 2;
        return s;
      };
      const byContent = new Map();
      list.forEach(c => {
        const ck = contentKey(c);
        const prev = byContent.get(ck);
        if (!prev) byContent.set(ck, c);
        else {
          const winner = score(c) >= score(prev)
            ? { ...prev, ...c, cover_url: c.cover_url || prev.cover_url || null, author: c.author?.display_name ? c.author : (prev.author || c.author) }
            : { ...c, ...prev, cover_url: prev.cover_url || c.cover_url || null, author: prev.author?.display_name ? prev.author : (c.author || prev.author) };
          byContent.set(ck, winner);
        }
      });
      return [...byContent.values()];
    } catch (_) {
      return [];
    }
  }, []);

  const enrichFundCampaigns = useCallback(async (rows) => {
    if (!rows?.length) return [];
    const uids = [...new Set(rows.map(r => r.user_id).filter(Boolean))];
    let profileMap = {};
    if (uids.length) {
      try {
        const { data: profiles } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url')
          .in('id', uids);
        const __subMap = await fetchSubscriptionPlans((profiles || []).map(p => p.id));
      (profiles || []).forEach(p => { profileMap[p.id] = { ...p, subscription_plan: __subMap[p.id] || null }; });
      } catch (_) {}
    }
    return rows.map(r => {
      const p = profileMap[r.user_id] || r.author || null;
      return {
        ...r,
        author: p ? {
          id: r.user_id,
          display_name: p.display_name || p.username || 'VAYPE User',
          username: p.username || 'user',
          avatar_url: p.avatar_url || null,
          subscription_plan: p.subscription_plan || null,
        } : (r.author || {
          id: r.user_id,
          display_name: 'VAYPE User',
          username: 'user',
          avatar_url: null,
          subscription_plan: null,
        }),
      };
    });
  }, []);

  // Back-compat aliases used by loaders
  const readFundList = useCallback((kind) => {
    const all = readFundCampaignsLocal();
    if (kind === 'drafts') return all.filter(c => c.status === 'draft');
    if (kind === 'published') return all.filter(c => c.status === 'published');
    return all;
  }, [readFundCampaignsLocal]);

  const writeFundList = useCallback((kind, list) => {
    // Merge into unified local store (Long Reads style)
    const all = readFundCampaignsLocal();
    const other = all.filter(c => {
      if (kind === 'drafts') return c.status !== 'draft';
      if (kind === 'published') return c.status !== 'published';
      return true;
    });
    const tagged = (list || []).map(c => ({
      ...c,
      status: kind === 'drafts' ? 'draft' : (kind === 'published' ? 'published' : (c.status || 'draft')),
    }));
    const map = new Map();
    [...other, ...tagged].forEach(c => { if (c?.id) map.set(String(c.id), c); });
    writeFundCampaignsLocal([...map.values()]);
  }, [readFundCampaignsLocal, writeFundCampaignsLocal]);

  const campaignStatusOf = (c) => {
    if (!c) return 'completed';
    if (c.status === 'draft') return 'draft';
    const end = c.ends_at ? new Date(c.ends_at).getTime() : 0;
    if (end && end <= Date.now()) return 'completed';
    return 'in_progress';
  };

  const campaignTimeLeftLabel = (endsAt) => {
    if (!endsAt) return 'No deadline';
    const ms = new Date(endsAt).getTime() - Date.now();
    if (ms <= 0) return 'Ended';
    const days = Math.floor(ms / 86400000);
    const hours = Math.floor((ms % 86400000) / 3600000);
    if (days >= 1) return `${days} day${days === 1 ? '' : 's'} left`;
    if (hours >= 1) return `${hours} hour${hours === 1 ? '' : 's'} left`;
    const mins = Math.max(1, Math.floor(ms / 60000));
    return `${mins} min left`;
  };

  const demoFundSeed = useCallback((type) => ([
    {
      id: `demo-${type}-1`,
      user_id: user?.id || 'demo',
      type, // 'project' | 'donation'
      title: type === 'project' ? 'Example: VAYPE Expansion' : 'Example: Community Relief Fund',
      description: type === 'project'
        ? 'Help bring a new social platform to more people.'
        : 'Support families and communities in need through transparent giving.',
      goal_amount: type === 'project' ? 10000 : 5000,
      raised_amount: type === 'project' ? 3500 : 1200,
      cover_url: null,
      status: 'published',
      ends_at: new Date(Date.now() + 12 * 86400000).toISOString(),
      created_at: new Date().toISOString(),
      author: {
        display_name: type === 'project' ? 'Project Creator' : 'Donation Organizer',
        username: type === 'project' ? 'creator' : 'organizer',
      },
      approved: true,
    },
  ]), [user?.id]);

  // Stable key so local-id + cloud-uuid for the same campaign collapse to one card
  const fundContentKey = (c) => {
    if (!c) return '';
    const uid = String(c.user_id || '');
    const typ = String(c.type || '');
    const title = String(c.title || '').trim().toLowerCase();
    const created = String(c.created_at || '').slice(0, 16); // yyyy-mm-ddThh:mm
    return `${uid}|${typ}|${title}|${created}`;
  };

  const dedupeFundCampaigns = (list = []) => {
    const byId = new Map();
    const byContent = new Map();
    const prefer = (a, b) => {
      // Prefer non-local / non-tmp ids (cloud UUID), then richer cover, then newer
      const score = (x) => {
        const id = String(x?.id || '');
        let s = 0;
        if (id && !id.startsWith('local-') && !id.startsWith('tmp-') && !id.startsWith('demo-')) s += 100;
        if (x?.cover_url) s += 10;
        if (x?.author?.display_name) s += 2;
        s += Math.min(5, String(x?.updated_at || x?.created_at || '').length / 6);
        return s;
      };
      return score(a) >= score(b) ? { ...b, ...a, cover_url: a.cover_url || b.cover_url || null, author: a.author?.display_name ? a.author : (b.author || a.author) }
        : { ...a, ...b, cover_url: b.cover_url || a.cover_url || null, author: b.author?.display_name ? b.author : (a.author || b.author) };
    };
    (list || []).forEach(c => {
      if (!c?.id) return;
      const id = String(c.id);
      byId.set(id, byId.has(id) ? prefer(byId.get(id), c) : c);
    });
    [...byId.values()].forEach(c => {
      const ck = fundContentKey(c);
      if (!ck) {
        byContent.set(String(c.id), c);
        return;
      }
      if (!byContent.has(ck)) byContent.set(ck, c);
      else byContent.set(ck, prefer(byContent.get(ck), c));
    });
    return [...byContent.values()].sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );
  };

  const loadFundCampaigns = useCallback(async (type, opts = {}) => {
    const append = Boolean(opts.append);
    if (!user?.id) return;
    const isProject = type === 'project';
    if (append) {
      if (fundLoadingMoreRef.current) return;
      if (isProject && !fundProjectsHasMoreRef.current) return;
      if (!isProject && !fundDonationsHasMoreRef.current) return;
      fundLoadingMoreRef.current = true;
    } else {
      if (isProject) setFundProjectsLoading(true);
      else setFundDonationsLoading(true);
    }

    try {
      const offset = append
        ? (isProject ? fundProjectsLenRef.current : fundDonationsLenRef.current)
        : 0;

      // 1) Cloud: every published campaign from every user (needs open SELECT RLS)
      let cloudRows = [];
      try {
        const { data, error } = await supabase.from('fund_campaigns')
          .select('*')
          .eq('type', type)
          .eq('status', 'published')
          .order('created_at', { ascending: false })
          .range(offset, offset + FUND_PAGE - 1);
        if (!error && Array.isArray(data)) cloudRows = data;
      } catch (_) {}

      // 2) Device sources: global mirror + every account's local fund store
      const devicePublished = readGlobalPublishedFund()
        .filter(c => c.type === type && c.status === 'published');

      // 3) Merge + content-dedupe so local-id and cloud-uuid of same campaign never double
      let merged = dedupeFundCampaigns([...cloudRows, ...devicePublished]);

      // Demo seed only when nothing at all on first page
      if (!append && merged.length === 0) {
        merged = demoFundSeed(type);
      }

      let rows;
      let hasMore;
      if (append) {
        // Append only new cloud page items not already in list
        const existingLen = isProject ? fundProjectsLenRef.current : fundDonationsLenRef.current;
        rows = cloudRows.length
          ? cloudRows
          : merged.slice(offset, offset + FUND_PAGE);
        hasMore = cloudRows.length >= FUND_PAGE
          || (!cloudRows.length && offset + FUND_PAGE < merged.length);
      } else {
        rows = merged.slice(0, FUND_PAGE);
        hasMore = cloudRows.length >= FUND_PAGE || merged.length > FUND_PAGE;
      }

      if (isProject) {
        fundProjectsHasMoreRef.current = hasMore;
        setFundProjectsHasMore(hasMore);
      } else {
        fundDonationsHasMoreRef.current = hasMore;
        setFundDonationsHasMore(hasMore);
      }

      const enriched = dedupeFundCampaigns(await enrichFundCampaigns(rows));

      if (append) {
        if (isProject) {
          setFundProjects(prev => {
            const next = dedupeFundCampaigns([...prev, ...enriched]);
            fundProjectsLenRef.current = next.length;
            return next;
          });
        } else {
          setFundDonations(prev => {
            const next = dedupeFundCampaigns([...prev, ...enriched]);
            fundDonationsLenRef.current = next.length;
            return next;
          });
        }
      } else {
        if (isProject) {
          fundProjectsLenRef.current = enriched.length;
          setFundProjects(enriched);
        } else {
          fundDonationsLenRef.current = enriched.length;
          setFundDonations(enriched);
        }
      }
    } finally {
      fundLoadingMoreRef.current = false;
      setFundProjectsLoading(false);
      setFundDonationsLoading(false);
    }
  }, [user?.id, readGlobalPublishedFund, demoFundSeed, enrichFundCampaigns]);

  const loadFundDrafts = useCallback(() => {
    if (!user?.id) return;
    const drafts = readFundCampaignsLocal()
      .filter(c => c.user_id === user.id && c.status === 'draft')
      .sort((a, b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
    setFundDrafts(drafts);
  }, [user?.id, readFundCampaignsLocal]);

  const loadMyCampaigns = useCallback(() => {
    if (!user?.id) return;
    const published = readFundCampaignsLocal().filter(c => c.user_id === user.id && c.status === 'published');
    const fromLists = [...fundProjects, ...fundDonations].filter(c => c.user_id === user.id);
    const map = new Map();
    [...published, ...fromLists].forEach(c => {
      if (!c?.id) return;
      map.set(String(c.id), { ...c, status_resolved: campaignStatusOf(c) });
    });
    setMyCampaignsList([...map.values()].sort((a, b) => (
      new Date(b.created_at || 0) - new Date(a.created_at || 0)
    )));
  }, [user?.id, readFundCampaignsLocal, fundProjects, fundDonations]);

  const openVaypeFund = () => {
    setFundTab('Projects');
    setScreen('VaypeFund');
    loadFundCampaigns('project');
    loadFundCampaigns('donation');
    loadFundDrafts();
  };

  const openVaypeAwards = () => {
    // Same General Top 10 source + refresh cycle as Daily VAYPE
    loadDailyTop10('General');
    setScreen('VaypeAwards');
  };

  // ---------- Communities helpers ----------
  const communityLocalKey = useCallback((kind) => (
    user?.id ? `vaype_community_${kind}_${user.id}` : `vaype_community_${kind}`
  ), [user?.id]);

  // Shared across accounts on this browser so every member sees posts/members
  const COMMUNITY_GLOBAL_POSTS_KEY = 'vaype_community_posts_global';
  const COMMUNITY_GLOBAL_MEMBERS_KEY = 'vaype_community_members_global';

  const readCommunityStore = useCallback((kind) => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(communityLocalKey(kind));
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }, [communityLocalKey]);

  const writeCommunityStore = useCallback((kind, list) => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(communityLocalKey(kind), JSON.stringify(list || []));
    } catch (_) {}
  }, [communityLocalKey]);

  const readGlobalCommunityPosts = useCallback(() => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(COMMUNITY_GLOBAL_POSTS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }, []);

  const writeGlobalCommunityPosts = useCallback((list) => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(COMMUNITY_GLOBAL_POSTS_KEY, JSON.stringify((list || []).slice(0, 500)));
    } catch (_) {}
  }, []);

  const readGlobalCommunityMembers = useCallback(() => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(COMMUNITY_GLOBAL_MEMBERS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }, []);

  const writeGlobalCommunityMembers = useCallback((list) => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(COMMUNITY_GLOBAL_MEMBERS_KEY, JSON.stringify(list || []));
    } catch (_) {}
  }, []);

  const upsertGlobalMember = useCallback((member) => {
    if (!member?.community_id || !member?.user_id) return;
    const all = readGlobalCommunityMembers();
    const next = [
      {
        community_id: String(member.community_id),
        user_id: String(member.user_id),
        role: member.role || 'member',
        display_name: member.display_name || 'Member',
        username: member.username || 'member',
        avatar_url: member.avatar_url || null,
        joined_at: member.joined_at || new Date().toISOString(),
      },
      ...all.filter(m =>
        !(String(m.community_id) === String(member.community_id)
          && String(m.user_id) === String(member.user_id))
      ),
    ];
    writeGlobalCommunityMembers(next);
  }, [readGlobalCommunityMembers, writeGlobalCommunityMembers]);

  const loadJoinedCommunities = useCallback(() => {
    if (!user?.id) return;
    const joined = readCommunityStore('joined');
    setJoinedCommunityIds(joined.map(String));
  }, [user?.id, readCommunityStore]);

  const loadCommunityCatalog = useCallback(async () => {
    let cloud = [];
    try {
      const { data, error } = await supabase
        .from('communities')
        .select('*')
        .order('member_count', { ascending: false })
        .limit(200);
      if (!error && Array.isArray(data)) cloud = data;
    } catch (_) {}

    const local = readCommunityStore('catalog');
    // Global device catalog (all accounts on this browser)
    let global = [];
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('vaype_communities_global');
        global = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(global)) global = [];
      }
    } catch (_) { global = []; }

    const map = new Map();
    DEMO_COMMUNITIES.forEach(c => {
      map.set(String(c.id), {
        ...c,
        username: c.username || String(c.name || '').toLowerCase().replace(/[^a-z0-9]/g, ''),
        privacy: c.privacy || 'public',
        allow_requests: true,
        rules: c.rules || '',
        owner_id: c.owner_id || null,
        created_at: c.created_at || new Date().toISOString(),
      });
    });
    [...global, ...local, ...cloud].forEach(c => {
      if (!c?.id) return;
      const prev = map.get(String(c.id));
      map.set(String(c.id), prev ? { ...prev, ...c } : c);
    });
    const rows = [...map.values()].sort((a, b) =>
      Number(b.member_count || 0) - Number(a.member_count || 0)
      || new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );
    setCommunityList(rows);
    return rows;
  }, [readCommunityStore]);

  const persistCommunityCatalog = useCallback((list) => {
    writeCommunityStore('catalog', list || []);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('vaype_communities_global', JSON.stringify(list || []));
      }
    } catch (_) {}
    setCommunityList(list || []);
  }, [writeCommunityStore]);

  const slugifyCommunityUsername = (raw) =>
    String(raw || '')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 30);

  const createCommunity = async () => {
    if (!user?.id || communityCreating || communityCreateLockRef.current) return;
    // One community per user
    const alreadyOwned = (communityList || []).find(c =>
      String(c.owner_id) === String(user.id) || String(c.created_by) === String(user.id)
    );
    if (alreadyOwned) {
      Alert.alert('Limit reached', 'You can create only one community. Open Create to manage yours.');
      openCommunityDetail(alreadyOwned);
      return;
    }
    const name = ccName.trim();
    let username = slugifyCommunityUsername(ccUsername || name);
    if (!name) {
      Alert.alert('Name required', 'Enter a community name.');
      return;
    }
    if (!username) {
      Alert.alert('Username required', 'Enter a unique community username.');
      return;
    }
    if (!ccCategory) {
      Alert.alert('Category required', 'Select a category.');
      return;
    }

    // Prevent duplicate username locally + cloud
    const existing = (communityList || []).find(
      c => String(c.username || '').toLowerCase() === username
    );
    if (existing) {
      Alert.alert('Username taken', 'Choose a different community username.');
      return;
    }

    communityCreateLockRef.current = true;
    setCommunityCreating(true);
    try {
      let coverUrl = null;
      let logoUrl = null;
      const uploadImg = async (file, folder) => {
        if (!file?.uri) return null;
        if (String(file.uri).startsWith('http')) return file.uri;
        try {
          const response = await fetch(file.uri);
          const blob = await response.blob();
          const ext = (file.fileName?.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          const path = `${user.id}/community/${folder}/${Date.now()}.${ext}`;
          const { error } = await supabase.storage.from('post-media').upload(path, blob, {
            contentType: file.mimeType || 'image/jpeg',
            upsert: false,
          });
          if (error) return file.uri;
          const { data: pub } = supabase.storage.from('post-media').getPublicUrl(path);
          return pub?.publicUrl || file.uri;
        } catch (_) {
          return file.uri;
        }
      };
      coverUrl = await uploadImg(ccCover, 'cover');
      logoUrl = await uploadImg(ccLogo, 'logo');

      const now = new Date().toISOString();
      const payload = {
        id: `local-comm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        username,
        description: ccDescription.trim(),
        category: ccCategory,
        privacy: ccPrivacy === 'private' ? 'private' : 'public',
        allow_requests: ccPrivacy === 'private' ? Boolean(ccAllowRequests) : true,
        rules: ccRules.trim(),
        cover_url: coverUrl,
        logo_url: logoUrl,
        symbol: name.slice(0, 1).toUpperCase(),
        member_count: 1,
        owner_id: user.id,
        created_by: user.id,
        created_at: now,
        updated_at: now,
        posting_permission: 'members', // members | admins
      };

      // Cloud insert
      try {
        const dbRow = {
          name: payload.name,
          username: payload.username,
          description: payload.description,
          category: payload.category,
          privacy: payload.privacy,
          allow_requests: payload.allow_requests,
          rules: payload.rules,
          cover_url: payload.cover_url,
          logo_url: payload.logo_url,
          symbol: payload.symbol,
          member_count: 1,
          owner_id: payload.owner_id,
          created_by: payload.created_by,
          created_at: payload.created_at,
          posting_permission: payload.posting_permission,
        };
        const { data, error } = await supabase.from('communities').insert(dbRow).select().maybeSingle();
        if (!error && data?.id) {
          payload.id = data.id;
        }
      } catch (_) {}

      // Persist catalog
      const nextCatalog = [payload, ...(communityList || []).filter(c => String(c.id) !== String(payload.id))];
      persistCommunityCatalog(nextCatalog);

      // Creator joins as owner + admin
      const joined = readCommunityStore('joined').map(String);
      if (!joined.includes(String(payload.id))) {
        writeCommunityStore('joined', [String(payload.id), ...joined]);
        setJoinedCommunityIds([String(payload.id), ...joined]);
      }
      const roles = readCommunityStore('roles');
      const roleMap = Array.isArray(roles) ? roles : [];
      const nextRoles = [
        {
          community_id: payload.id,
          user_id: user.id,
          role: 'owner',
          created_at: now,
          display_name: profile?.display_name || 'User',
          username: profile?.username || 'user',
          avatar_url: profile?.avatar_url || null,
        },
        ...roleMap.filter(r => !(String(r.community_id) === String(payload.id) && String(r.user_id) === String(user.id))),
      ];
      writeCommunityStore('roles', nextRoles);
      upsertGlobalMember({
        community_id: payload.id,
        user_id: user.id,
        role: 'owner',
        display_name: profile?.display_name || 'User',
        username: profile?.username || 'user',
        avatar_url: profile?.avatar_url || null,
      });

      // Reset form
      setCcName('');
      setCcUsername('');
      setCcDescription('');
      setCcCategory('');
      setCcPrivacy('public');
      setCcAllowRequests(true);
      setCcRules('');
      setCcCover(null);
      setCcLogo(null);

      setSelectedCommunity(payload);
      setCommunityDetailTab('Posts');
      setCommunityDetailPosts([]);
      setCommunityView('detail');
      setCommunityTab('Home');
      setCommunityHomeFilter('My Communities');
      Alert.alert('Community created', `${payload.name} is ready. You can publish the first post.`);
    } catch (e) {
      Alert.alert('Could not create', e?.message || 'Please try again.');
    } finally {
      setCommunityCreating(false);
      communityCreateLockRef.current = false;
    }
  };

  const openCommunityOriginalPost = (original, fromPost) => {
    if (!original?.id) return;
    const cid = original.community_id || fromPost?.community_id || original.community?.id || fromPost?.community?.id;
    const community =
      (communityList || []).find(c => String(c.id) === String(cid))
      || DEMO_COMMUNITIES.find(c => String(c.id) === String(cid))
      || original.community
      || fromPost?.community
      || selectedCommunity;
    if (!community?.id && !cid) {
      // Fallback: still show post inside Communities shell
      setCommunityFocusPost({
        ...original,
        community: original.community || fromPost?.community,
        community_id: original.community_id || fromPost?.community_id,
      });
      setCommunityView('post');
      setScreen('Communities');
      return;
    }
    const resolvedCommunity = community?.id
      ? community
      : { id: cid, name: original.community?.name || fromPost?.community?.name || 'Community', ...community };
    setSelectedCommunity(resolvedCommunity);
    setCommunityFocusPost({
      ...original,
      community: original.community || resolvedCommunity,
      community_id: original.community_id || resolvedCommunity.id,
    });
    setCommunityDetailTab('Posts');
    setCommunityView('post');
    setScreen('Communities');
    // Ensure community posts are loaded for context when going back
    openCommunityDetail(resolvedCommunity, { stayOnPost: true });
  };

  const openCommunityDetail = (community, opts = {}) => {
    if (!community) return;
    setSelectedCommunity(community);
    setCommunityDetailTab('Posts');
    if (!opts.stayOnPost) {
      setCommunityFocusPost(null);
      setCommunityView('detail');
    } else if (communityView !== 'post') {
      setCommunityView('detail');
    }
    // Async load of posts + members for this community (cloud + local + global)
    (async () => {
      const cid = String(community.id);
      let cloudPosts = [];
      try {
        const { data } = await supabase
          .from('community_posts')
          .select('*')
          .eq('community_id', community.id)
          .order('created_at', { ascending: false })
          .limit(100);
        if (Array.isArray(data)) cloudPosts = cloudPosts.concat(data);
      } catch (_) {}
      try {
        const { data } = await supabase
          .from('posts')
          .select('*')
          .eq('community_id', community.id)
          .order('created_at', { ascending: false })
          .limit(100);
        if (Array.isArray(data)) cloudPosts = cloudPosts.concat(data);
      } catch (_) {}

      const localPosts = readCommunityStore('posts');
      const globalPosts = readGlobalCommunityPosts();
      const feedPosts = (communityPosts || []).filter(p => String(p.community_id) === cid);
      const postMap = new Map();
      [...cloudPosts, ...globalPosts, ...localPosts, ...feedPosts].forEach(p => {
        if (!p?.id) return;
        if (String(p.community_id) !== cid) return;
        if (p.status === 'removed') return;
        postMap.set(String(p.id), p);
      });
      // Dedupe same logical post (local + cloud + dual-write leftovers)
      const byFinger = new Map();
      [...postMap.values()].forEach(p => {
        const key = `${p.user_id}|${p.community_id}|${(p.content || '').trim()}|${String(p.created_at || '').slice(0, 16)}`;
        const prev = byFinger.get(key);
        const prefer = (!prev)
          || (String(p.id).startsWith('local-') === false && String(prev.id).startsWith('local-'))
          || (p.author && !prev.author);
        if (prefer) byFinger.set(key, p);
      });
      let posts = [...byFinger.values()]
        .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
      try {
        posts = await enrichCommunityPosts(posts);
      } catch (_) {}
      setCommunityDetailPosts(posts);

      // Members from every source
      const memberMap = new Map();
      const addMember = (m) => {
        if (!m?.user_id) return;
        const id = String(m.user_id);
        const prev = memberMap.get(id);
        memberMap.set(id, {
          user_id: id,
          role: m.role || prev?.role || 'member',
          display_name: m.display_name || prev?.display_name || 'Member',
          username: m.username || prev?.username || 'member',
          avatar_url: m.avatar_url !== undefined ? m.avatar_url : (prev?.avatar_url || null),
        });
      };

      if (community.owner_id) {
        addMember({
          user_id: community.owner_id,
          role: 'owner',
          display_name: String(community.owner_id) === String(user?.id)
            ? (profile?.display_name || 'You')
            : (community.owner_name || 'Creator'),
          username: String(community.owner_id) === String(user?.id)
            ? (profile?.username || 'user')
            : (community.owner_username || 'creator'),
          avatar_url: String(community.owner_id) === String(user?.id) ? (profile?.avatar_url || null) : null,
        });
      }

      readGlobalCommunityMembers()
        .filter(r => String(r.community_id) === cid)
        .forEach(addMember);

      readCommunityStore('roles')
        .filter(r => String(r.community_id) === cid)
        .forEach(r => addMember({
          user_id: r.user_id,
          role: r.role,
          display_name: String(r.user_id) === String(user?.id)
            ? (profile?.display_name || 'You')
            : (r.display_name || 'Member'),
          username: String(r.user_id) === String(user?.id)
            ? (profile?.username || 'user')
            : (r.username || 'member'),
          avatar_url: String(r.user_id) === String(user?.id) ? (profile?.avatar_url || null) : r.avatar_url,
        }));

      posts.forEach(p => {
        if (!p.user_id) return;
        addMember({
          user_id: p.user_id,
          role: String(p.user_id) === String(community.owner_id) ? 'owner' : 'member',
          display_name: p.author?.display_name || 'Member',
          username: p.author?.username || 'member',
          avatar_url: p.author?.avatar_url || null,
        });
      });

      // Profiles for any member still missing a real name
      try {
        const needIds = [...memberMap.values()]
          .filter(m => !m.display_name || m.display_name === 'Member' || m.display_name === 'Creator')
          .map(m => m.user_id);
        if (needIds.length) {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id,username,display_name,avatar_url')
            .in('id', needIds);
          (profiles || []).forEach(p => {
            addMember({
              user_id: p.id,
              display_name: p.display_name || p.username || 'Member',
              username: p.username || 'member',
              avatar_url: p.avatar_url || null,
            });
          });
        }
      } catch (_) {}

      if (joinedCommunityIds.includes(cid) && user?.id) {
        addMember({
          user_id: user.id,
          role: String(community.owner_id) === String(user.id) ? 'owner' : 'member',
          display_name: profile?.display_name || 'You',
          username: profile?.username || 'user',
          avatar_url: profile?.avatar_url || null,
        });
      }

      const members = [...memberMap.values()].sort((a, b) => {
        const rank = (r) => (r === 'owner' ? 0 : r === 'admin' ? 1 : r === 'moderator' ? 2 : 3);
        return rank(a.role) - rank(b.role) || String(a.display_name).localeCompare(String(b.display_name));
      });
      setCommunityMembers(members);
      const pending = readCommunityStore('join_requests')
        .filter(r => String(r.community_id) === cid && r.status === 'pending');
      setCommunityPendingRequests(pending);
    })();
  };

  const getMyCommunityRole = (communityId) => {
    if (!user?.id || !communityId) return null;
    const roles = readCommunityStore('roles');
    const mine = (roles || []).find(
      r => String(r.community_id) === String(communityId) && String(r.user_id) === String(user.id)
    );
    if (mine?.role) return mine.role;
    const c = (communityList || []).find(x => String(x.id) === String(communityId));
    if (c && String(c.owner_id) === String(user.id)) return 'owner';
    if (joinedCommunityIds.includes(String(communityId))) return 'member';
    return null;
  };

  const requestOrJoinCommunity = (community) => {
    if (!user?.id || !community?.id) return;
    const id = String(community.id);
    if (joinedCommunityIds.includes(id)) {
      // Leave
      const next = joinedCommunityIds.filter(x => x !== id);
      writeCommunityStore('joined', next);
      setJoinedCommunityIds(next);
      if (selectedCommunity && String(selectedCommunity.id) === id) {
        setSelectedCommunity({ ...selectedCommunity });
      }
      return;
    }
    if (community.privacy === 'private') {
      const reqs = readCommunityStore('join_requests');
      const exists = reqs.some(
        r => String(r.community_id) === id && String(r.user_id) === String(user.id) && r.status === 'pending'
      );
      if (exists) {
        Alert.alert('Request pending', 'Your join request is waiting for approval.');
        return;
      }
      const next = [{
        id: `req-${Date.now()}`,
        community_id: id,
        user_id: user.id,
        status: 'pending',
        created_at: new Date().toISOString(),
        display_name: profile?.display_name || 'User',
        username: profile?.username || 'user',
      }, ...reqs];
      writeCommunityStore('join_requests', next);
      setCommunityPendingRequests(next.filter(r => String(r.community_id) === id && r.status === 'pending'));
      Alert.alert('Request sent', 'Admins will review your membership request.');
      return;
    }
    // Public join
    const next = [id, ...joinedCommunityIds];
    writeCommunityStore('joined', next);
    setJoinedCommunityIds(next);
    const roles = readCommunityStore('roles');
    writeCommunityStore('roles', [
      {
        community_id: id,
        user_id: user.id,
        role: 'member',
        created_at: new Date().toISOString(),
        display_name: profile?.display_name || 'User',
        username: profile?.username || 'user',
        avatar_url: profile?.avatar_url || null,
      },
      ...(roles || []).filter(r => !(String(r.community_id) === id && String(r.user_id) === String(user.id))),
    ]);
    upsertGlobalMember({
      community_id: id,
      user_id: user.id,
      role: 'member',
      display_name: profile?.display_name || 'User',
      username: profile?.username || 'user',
      avatar_url: profile?.avatar_url || null,
    });
    // bump member_count locally
    const catalog = (communityList || []).map(c =>
      String(c.id) === id ? { ...c, member_count: Number(c.member_count || 0) + 1 } : c
    );
    persistCommunityCatalog(catalog);
    if (selectedCommunity && String(selectedCommunity.id) === id) {
      setSelectedCommunity({ ...selectedCommunity, member_count: Number(selectedCommunity.member_count || 0) + 1 });
    }
  };

  const saveCommunitySettings = (updates) => {
    if (!selectedCommunity?.id) return;
    const role = getMyCommunityRole(selectedCommunity.id);
    if (role !== 'owner' && role !== 'admin') {
      Alert.alert('Permission denied', 'Only owners and administrators can edit settings.');
      return;
    }
    const next = {
      ...selectedCommunity,
      ...updates,
      updated_at: new Date().toISOString(),
    };
    const catalog = (communityList || []).map(c =>
      String(c.id) === String(next.id) ? next : c
    );
    persistCommunityCatalog(catalog);
    setSelectedCommunity(next);
    // Best-effort cloud
    (async () => {
      try {
        if (!String(next.id).startsWith('local-')) {
          await supabase.from('communities').update({
            name: next.name,
            username: next.username,
            description: next.description,
            category: next.category,
            privacy: next.privacy,
            allow_requests: next.allow_requests,
            rules: next.rules,
            cover_url: next.cover_url,
            logo_url: next.logo_url,
            posting_permission: next.posting_permission,
            updated_at: next.updated_at,
          }).eq('id', next.id);
        }
      } catch (_) {}
    })();
    Alert.alert('Saved', 'Community settings updated.');
  };

  const deleteCommunity = () => {
    if (!selectedCommunity?.id) return;
    if (String(selectedCommunity.owner_id) !== String(user?.id) && getMyCommunityRole(selectedCommunity.id) !== 'owner') {
      Alert.alert('Permission denied', 'Only the owner can delete this community.');
      return;
    }
    Alert.alert(
      'Delete community?',
      'This permanently removes the community listing on this device. Posts stay in your local history but leave the community.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            const id = String(selectedCommunity.id);
            const catalog = (communityList || []).filter(c => String(c.id) !== id);
            persistCommunityCatalog(catalog);
            const joined = joinedCommunityIds.filter(x => x !== id);
            writeCommunityStore('joined', joined);
            setJoinedCommunityIds(joined);
            try {
              if (!id.startsWith('local-')) {
                supabase.from('communities').delete().eq('id', id);
              }
            } catch (_) {}
            setSelectedCommunity(null);
            setCommunityView('main');
            setCommunityTab('Home');
          },
        },
      ],
    );
  };

  const enrichCommunityPosts = useCallback(async (rows) => {
    if (!rows?.length) return [];
    const uids = [...new Set(rows.map(r => r.user_id).filter(Boolean))];
    const cids = [...new Set(rows.map(r => r.community_id).filter(Boolean))];
    let profileMap = {};
    let communityMap = {};
    try {
      if (uids.length) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id,username,display_name,avatar_url')
          .in('id', uids);
        const __subMap = await fetchSubscriptionPlans((profiles || []).map(p => p.id));
      (profiles || []).forEach(p => { profileMap[p.id] = { ...p, subscription_plan: __subMap[p.id] || null }; });
      }
    } catch (_) {}
    communityList.forEach(c => { communityMap[c.id] = c; });
    rows.forEach(r => {
      if (r.community?.id) communityMap[r.community.id] = r.community;
    });
    // Fill missing community meta from catalog / demo
    cids.forEach(id => {
      if (!communityMap[id]) {
        const demo = DEMO_COMMUNITIES.find(d => d.id === id);
        if (demo) communityMap[id] = demo;
      }
    });
    // Engagement is per feed card id only (original and repost are independent)
    const likedSet = new Set(readCommunityEngagement('likes').map(String));
    const bmRaw = readCommunityEngagement('bookmarks');
    const bmSet = new Set(bmRaw.map(item => String(item.id || item)));
    const isLiked = (r) => Boolean(r.liked) || likedSet.has(String(r.id));
    const isBookmarked = (r) => Boolean(r.bookmarked) || bmSet.has(String(r.id));
    return rows.map(r => {
      const p = profileMap[r.user_id] || r.author || null;
      const community = communityMap[r.community_id] || r.community || null;
      let originalPost = r.originalPost || null;
      // Reattach original for pure community reposts from global/local stores
      if (r.repost_of_id && !originalPost) {
        const all = [...readGlobalCommunityPosts(), ...readCommunityStore('posts')];
        originalPost = all.find(x => String(x.id) === String(r.repost_of_id)) || null;
      }
      if (originalPost) {
        originalPost = {
          ...originalPost,
          liked: isLiked(originalPost),
          bookmarked: isBookmarked(originalPost),
        };
      }
      return {
        ...r,
        originalPost,
        author: p ? {
          id: r.user_id,
          display_name: p.display_name || p.username || 'VAYPE User',
          username: p.username || 'user',
          avatar_url: p.avatar_url || null,
          subscription_plan: p.subscription_plan || null,
        } : (r.author || {
          display_name: profile?.display_name || 'VAYPE User',
          username: profile?.username || 'user',
          avatar_url: profile?.avatar_url || null,
          subscription_plan: r.author?.subscription_plan || null,
        }),
        community: community ? {
          id: community.id,
          name: community.name,
          symbol: community.symbol || (community.name || 'C').slice(0, 1).toUpperCase(),
          category: community.category || 'General',
        } : r.community || null,
        liked: isLiked(r),
        bookmarked: isBookmarked(r),
        likeCount: Number(r.likeCount ?? r.like_count ?? 0),
        repostCount: Number(r.repostCount ?? r.repost_count ?? 0),
        replyCount: Number(r.replyCount ?? r.comment_count ?? 0),
      };
    });
  }, [communityList, profile, readCommunityEngagement, readGlobalCommunityPosts, readCommunityStore]);

  const loadCommunityPosts = useCallback(async (opts = {}) => {
    if (!user?.id) return;
    const append = Boolean(opts.append);
    const filter = opts.filter || communityHomeFilter;
    const tab = opts.tab || communityTab;
    const category = opts.category || communityExploreCategory;

    if (append) {
      if (communityLoadingMoreRef.current || !communityHasMoreRef.current) return;
      communityLoadingMoreRef.current = true;
      setCommunityPostsLoadingMore(true);
    } else {
      setCommunityPostsLoading(true);
      communityPostsLenRef.current = 0;
      communityHasMoreRef.current = true;
      setCommunityPostsHasMore(true);
    }

    try {
      const offset = append ? communityPostsLenRef.current : 0;
      let cloudRows = [];

      // Always try BOTH tables (don't stop after first success) so every member's posts appear
      try {
        let q = supabase
          .from('community_posts')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(COMMUNITY_PAGE * 3);
        if (tab === 'Home' && filter === 'My Posts') q = q.eq('user_id', user.id);
        const { data, error } = await q;
        if (!error && Array.isArray(data)) cloudRows = cloudRows.concat(data);
      } catch (_) {}

      try {
        let q = supabase
          .from('posts')
          .select('id,user_id,content,media_url,media_type,parent_post_id,repost_of_id,community_id,created_at,like_count,comment_count,repost_count')
          .not('community_id', 'is', null)
          .order('created_at', { ascending: false })
          .limit(COMMUNITY_PAGE * 3);
        if (tab === 'Home' && filter === 'My Posts') q = q.eq('user_id', user.id);
        const { data, error } = await q;
        if (!error && Array.isArray(data)) cloudRows = cloudRows.concat(data);
      } catch (_) {}

      // Merge cloud + user-local + global, then hard-dedupe (same post was written to multiple stores)
      const localPosts = readCommunityStore('posts');
      const globalPosts = readGlobalCommunityPosts();
      const byId = new Map();
      [...cloudRows, ...globalPosts, ...localPosts].forEach(p => {
        if (!p?.id) return;
        if (!p.community_id) return;
        if (p.status === 'removed') return;
        const prev = byId.get(String(p.id));
        if (!prev || (p.author && !prev.author) || (p.community && !prev.community)) {
          byId.set(String(p.id), prev ? { ...prev, ...p } : p);
        } else {
          byId.set(String(p.id), { ...p, ...prev });
        }
      });
      // Fingerprint dedupe: same author + community + content + ~minute = one post
      // Prefer cloud UUID over local-cpost-*
      const byFinger = new Map();
      const finger = (p) => {
        const t = String(p.created_at || '').slice(0, 16); // yyyy-mm-ddThh:mm
        return `${p.user_id}|${p.community_id}|${(p.content || '').trim()}|${t}`;
      };
      const scoreRow = (p) => {
        let s = 0;
        if (p.id && !String(p.id).startsWith('local-')) s += 10;
        if (p.author) s += 2;
        if (p.community?.name) s += 1;
        return s;
      };
      [...byId.values()].forEach(p => {
        const key = finger(p);
        const prev = byFinger.get(key);
        if (!prev || scoreRow(p) > scoreRow(prev)) byFinger.set(key, p);
      });
      let merged = [...byFinger.values()];
      // Persist cleaned global list so duplicates don't come back
      try {
        writeGlobalCommunityPosts(merged.slice(0, 500));
        writeCommunityStore('posts', merged.filter(p => String(p.user_id) === String(user.id)).slice(0, 200));
      } catch (_) {}

      // Apply filters — Trending / Latest / Explore show ALL community posts from all members
      if (tab === 'Home') {
        if (filter === 'My Posts') {
          merged = merged.filter(p => String(p.user_id) === String(user.id));
        } else if (filter === 'My Communities') {
          const joined = new Set(readCommunityStore('joined').map(String));
          merged = merged.filter(p => joined.has(String(p.community_id)));
        } else if (filter === 'Bookmarks') {
          const bm = readCommunityEngagement('bookmarks');
          const bmIds = new Set(bm.map(item => String(item.id || item)));
          // Prefer full bookmarked objects; also match any feed post that is bookmarked
          const fromStore = bm
            .map(item => (typeof item === 'object' && item?.id ? item : null))
            .filter(Boolean);
          const fromFeed = merged.filter(p => bmIds.has(String(p.id)));
          const map = new Map();
          [...fromStore, ...fromFeed].forEach(p => {
            if (p?.id) map.set(String(p.id), { ...p, bookmarked: true });
          });
          merged = [...map.values()].sort(
            (a, b) => new Date(b.saved_at || b.created_at || 0) - new Date(a.saved_at || a.created_at || 0)
          );
        } else if (filter === 'Trending') {
          merged = merged.sort((a, b) => {
            const score = (x) => Number(x.like_count || x.likeCount || 0) * 3
              + Number(x.comment_count || 0) * 2
              + Number(x.repost_count || 0);
            return score(b) - score(a) || new Date(b.created_at || 0) - new Date(a.created_at || 0);
          });
        } else {
          // Latest — all community posts
          merged = merged.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
        }
      } else if (tab === 'Explore') {
        if (category && category !== 'General') {
          const catCommunities = new Set(
            (communityList.length ? communityList : DEMO_COMMUNITIES)
              .filter(c => c.category === category)
              .map(c => String(c.id))
          );
          merged = merged.filter(p => {
            if (catCommunities.has(String(p.community_id))) return true;
            if (p.community?.category === category) return true;
            return false;
          });
        }
        merged = merged.sort((a, b) => {
          const score = (x) => Number(x.like_count || x.likeCount || 0) * 3
            + Number(x.comment_count || 0) * 2
            + Number(x.repost_count || 0);
          return score(b) - score(a) || new Date(b.created_at || 0) - new Date(a.created_at || 0);
        });
      }

      const page = merged.slice(offset, offset + COMMUNITY_PAGE);
      const hasMore = offset + COMMUNITY_PAGE < merged.length;
      communityHasMoreRef.current = hasMore;
      setCommunityPostsHasMore(hasMore);

      const enriched = await enrichCommunityPosts(page);

      if (append) {
        setCommunityPosts(prev => {
          const seen = new Set(prev.map(p => String(p.id)));
          const next = [...prev, ...enriched.filter(p => !seen.has(String(p.id)))];
          communityPostsLenRef.current = next.length;
          return next;
        });
      } else {
        communityPostsLenRef.current = enriched.length;
        setCommunityPosts(enriched);
      }
    } finally {
      communityLoadingMoreRef.current = false;
      setCommunityPostsLoading(false);
      setCommunityPostsLoadingMore(false);
      setCommunityRefreshing(false);
    }
  }, [
    user?.id, communityHomeFilter, communityTab, communityExploreCategory,
    readCommunityStore, readGlobalCommunityPosts, enrichCommunityPosts, communityList,
  ]);

  const openCommunities = () => {
    // Migrate this user's local posts into the shared global feed once
    try {
      const local = readCommunityStore('posts');
      if (local.length) {
        const global = readGlobalCommunityPosts();
        const map = new Map();
        [...global, ...local].forEach(p => { if (p?.id) map.set(String(p.id), p); });
        writeGlobalCommunityPosts([...map.values()]);
      }
      // Ensure current user is listed as member of each joined community
      const joined = readCommunityStore('joined');
      joined.forEach(cid => {
        upsertGlobalMember({
          community_id: cid,
          user_id: user?.id,
          role: 'member',
          display_name: profile?.display_name || 'User',
          username: profile?.username || 'user',
          avatar_url: profile?.avatar_url || null,
        });
      });
    } catch (_) {}
    setCommunityTab('Home');
    setCommunityHomeFilter('Trending');
    setCommunitySearchOpen(false);
    setCommunitySearchText('');
    setScreen('Communities');
    loadJoinedCommunities();
    loadCommunityCatalog().then(() => {
      loadCommunityPosts({ tab: 'Home', filter: 'Trending' });
    });
  };

  const toggleJoinCommunity = (communityId) => {
    if (!user?.id || !communityId) return;
    const joined = readCommunityStore('joined').map(String);
    const id = String(communityId);
    let next;
    if (joined.includes(id)) next = joined.filter(x => x !== id);
    else next = [id, ...joined];
    writeCommunityStore('joined', next);
    setJoinedCommunityIds(next);
  };

  const runCommunitySearch = (text) => {
    const q = (text || '').trim().toLowerCase();
    if (!q) {
      setCommunitySearchResults({ communities: [], posts: [] });
      return;
    }
    const cats = communityList.length ? communityList : DEMO_COMMUNITIES;
    const communities = cats.filter(c =>
      (c.name || '').toLowerCase().includes(q)
      || (c.description || '').toLowerCase().includes(q)
      || (c.category || '').toLowerCase().includes(q)
    );
    const posts = (communityPosts.length ? communityPosts : readCommunityStore('posts'))
      .filter(p =>
        (p.content || '').toLowerCase().includes(q)
        || (p.community?.name || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
    setCommunitySearchResults({ communities, posts });
  };

  const pickCommunityComposeMedia = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.All,
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setCommunityComposeMedia({
        uri: asset.uri,
        type: asset.type === 'video' ? 'video' : 'image',
        mimeType: asset.mimeType,
        fileName: asset.fileName,
      });
    } catch (e) {
      Alert.alert('Media', e?.message || 'Could not open library.');
    }
  };

  const publishCommunityPost = async () => {
    if (!user?.id || communityPublishing) return;
    if (!communityComposeTarget?.id) {
      Alert.alert('Select a community', 'Choose a community before publishing.');
      return;
    }
    const content = communityComposeText.trim();
    if (!content && !communityComposeMedia) {
      Alert.alert('Empty post', 'Write something or add a photo/video.');
      return;
    }
    setCommunityPublishing(true);
    try {
      let mediaUrl = null;
      let mediaType = null;
      if (communityComposeMedia?.uri) {
        try {
          const response = await fetch(communityComposeMedia.uri);
          const blob = await response.blob();
          const ext = (communityComposeMedia.fileName?.split('.').pop()
            || (communityComposeMedia.type === 'video' ? 'mp4' : 'jpg'))
            .toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          const path = `${user.id}/community/${Date.now()}.${ext}`;
          const { error: uploadError } = await supabase.storage
            .from('post-media')
            .upload(path, blob, {
              contentType: communityComposeMedia.mimeType
                || (communityComposeMedia.type === 'video' ? 'video/mp4' : 'image/jpeg'),
              upsert: false,
            });
          if (!uploadError) {
            const { data: publicData } = supabase.storage.from('post-media').getPublicUrl(path);
            mediaUrl = publicData.publicUrl;
            mediaType = communityComposeMedia.type;
          }
        } catch (_) {}
      }

      const payload = {
        id: `local-cpost-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        user_id: user.id,
        community_id: communityComposeTarget.id,
        content,
        media_url: mediaUrl,
        media_type: mediaType,
        like_count: 0,
        comment_count: 0,
        repost_count: 0,
        created_at: new Date().toISOString(),
        community: {
          id: communityComposeTarget.id,
          name: communityComposeTarget.name,
          symbol: communityComposeTarget.symbol
            || (communityComposeTarget.name || 'C').slice(0, 1).toUpperCase(),
          category: communityComposeTarget.category || 'General',
        },
        author: {
          display_name: profile?.display_name || 'VAYPE User',
          username: profile?.username || 'user',
          avatar_url: profile?.avatar_url || null,
        },
      };

      // Ensure poster is listed as member globally
      upsertGlobalMember({
        community_id: payload.community_id,
        user_id: user.id,
        role: String(communityComposeTarget.owner_id) === String(user.id) ? 'owner' : 'member',
        display_name: profile?.display_name || 'User',
        username: profile?.username || 'user',
        avatar_url: profile?.avatar_url || null,
      });

      // Single cloud write (prefer community_posts; fall back to posts) — avoids 2–3 duplicates
      let savedToCloud = false;
      try {
        const dbRow = {
          user_id: payload.user_id,
          community_id: payload.community_id,
          content: payload.content,
          media_url: payload.media_url,
          media_type: payload.media_type,
          like_count: 0,
          created_at: payload.created_at,
        };
        const { data, error } = await supabase.from('community_posts').insert(dbRow).select().maybeSingle();
        if (!error && data?.id) {
          payload.id = data.id;
          savedToCloud = true;
        }
      } catch (_) {}
      if (!savedToCloud) {
        try {
          const postRow = {
            user_id: payload.user_id,
            content: payload.content,
            community_id: payload.community_id,
            media_url: payload.media_url || null,
            created_at: payload.created_at,
          };
          const { data, error } = await supabase.from('posts').insert(postRow).select().maybeSingle();
          if (!error && data?.id) {
            payload.id = data.id;
            savedToCloud = true;
          }
        } catch (_) {}
      }

      // One copy only in local + global (strip any prior same fingerprint / local draft ids)
      const sameFinger = (p) =>
        String(p.user_id) === String(payload.user_id)
        && String(p.community_id) === String(payload.community_id)
        && (p.content || '').trim() === (payload.content || '').trim()
        && String(p.created_at || '').slice(0, 16) === String(payload.created_at || '').slice(0, 16);
      const local = readCommunityStore('posts')
        .filter(p => String(p.id) !== String(payload.id) && !sameFinger(p));
      local.unshift(payload);
      writeCommunityStore('posts', local);
      const g = readGlobalCommunityPosts()
        .filter(p => String(p.id) !== String(payload.id) && !sameFinger(p));
      g.unshift(payload);
      writeGlobalCommunityPosts(g);

      setCommunityComposeOpen(false);
      setCommunityComposeText('');
      setCommunityComposeMedia(null);
      setCommunityComposeTarget(null);
      setCommunityFabSheet(false);
      setCommunityPosts(prev => {
        const next = prev.filter(p => String(p.id) !== String(payload.id) && !sameFinger(p));
        return [payload, ...next];
      });
      if (communityView === 'detail' && selectedCommunity && String(selectedCommunity.id) === String(payload.community_id)) {
        setCommunityDetailPosts(prev => {
          const next = prev.filter(p => String(p.id) !== String(payload.id) && !sameFinger(p));
          return [payload, ...next];
        });
      } else {
        setCommunityTab('Home');
        setCommunityHomeFilter('Latest');
        loadCommunityPosts({ tab: 'Home', filter: 'Latest' });
      }
      Alert.alert('Published', `Posted in ${communityComposeTarget.name}.`);
    } catch (e) {
      Alert.alert('Could not publish', e?.message || 'Try again.');
    } finally {
      setCommunityPublishing(false);
    }
  };

  const openFundDrafts = () => {
    loadFundDrafts();
    setScreen('FundDrafts');
  };

  const openMyCampaigns = () => {
    loadMyCampaigns();
    setMyCampaignsFilter('In Progress');
    setScreen('MyCampaigns');
  };

  const openCreateCampaign = (type = 'project') => {
    setCampaignComposeType(type);
    setEditingCampaignId(null);
    setCampaignTitle('');
    setCampaignDescription('');
    setCampaignGoal('');
    // default end = 30 days from now (datetime-local friendly)
    const d = new Date(Date.now() + 30 * 86400000);
    const isoLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    setCampaignEndsAt(isoLocal);
    setCampaignCover(null);
    setScreen('CreateCampaign');
  };

  const openEditCampaign = (campaign) => {
    if (!campaign) return;
    setEditingCampaignId(campaign.id);
    setCampaignComposeType(campaign.type || 'project');
    setCampaignTitle(campaign.title || '');
    setCampaignDescription(campaign.description || '');
    setCampaignGoal(String(campaign.goal_amount || ''));
    if (campaign.ends_at) {
      const d = new Date(campaign.ends_at);
      const isoLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      setCampaignEndsAt(isoLocal);
    } else {
      setCampaignEndsAt('');
    }
    setCampaignCover(campaign.cover_url ? { uri: campaign.cover_url } : null);
    setScreen('CreateCampaign');
  };

  const pickCampaignCover = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Please allow VAYPE to access your photo library.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const asset = result.assets[0];
      setCampaignCover({
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName || null,
      });
    } catch (e) {
      Alert.alert('Unable to select image', e.message || 'Please try again.');
    }
  };

  const saveCampaign = async (asStatus) => {
    if (!user?.id || campaignPublishing) return;
    const title = campaignTitle.trim();
    const description = campaignDescription.trim();
    const goal = Number(String(campaignGoal).replace(/[^0-9.]/g, '')) || 0;

    // Same rules as Long Reads: drafts only need a title; publish needs full fields
    if (!title) {
      Alert.alert('Title required', 'Give your campaign a title.');
      return;
    }
    if (asStatus === 'published') {
      if (!description) {
        Alert.alert('Description required', 'Add a short description before publishing.');
        return;
      }
      if (!goal || goal <= 0) {
        Alert.alert('Goal required', 'Set a fundraising goal amount.');
        return;
      }
      if (!campaignEndsAt) {
        Alert.alert('End date required', 'Set when fundraising ends.');
        return;
      }
      const endsCheck = new Date(campaignEndsAt);
      if (Number.isNaN(endsCheck.getTime()) || endsCheck.getTime() <= Date.now()) {
        Alert.alert('Invalid end date', 'Choose a future end date and time.');
        return;
      }
    }

    setCampaignPublishing(true);
    const now = new Date().toISOString();
    let coverUrl = campaignCover?.uri || null;
    let endsIso = null;
    if (campaignEndsAt) {
      const ends = new Date(campaignEndsAt);
      if (!Number.isNaN(ends.getTime())) endsIso = ends.toISOString();
    }

    try {
      // Cover upload — public URL preferred; data URL fallback so card still shows image
      if (campaignCover?.uri && !String(campaignCover.uri).startsWith('http')
          && !String(campaignCover.uri).startsWith('data:')) {
        try {
          const response = await fetch(campaignCover.uri);
          const blob = await response.blob();
          const ext = (campaignCover.fileName?.split('.').pop() || 'jpg')
            .toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          const path = `${user.id}/fund/${Date.now()}.${ext}`;
          const { error: uploadError } = await supabase.storage
            .from('post-media').upload(path, blob, {
              contentType: campaignCover.mimeType || blob.type || 'image/jpeg',
              upsert: false,
            });
          if (!uploadError) {
            const { data: publicData } = supabase.storage.from('post-media').getPublicUrl(path);
            coverUrl = publicData.publicUrl;
          } else {
            // Persist as data URL so Featured still shows the cover offline
            coverUrl = await new Promise((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result || campaignCover.uri);
              reader.onerror = () => resolve(campaignCover.uri);
              reader.readAsDataURL(blob);
            });
          }
        } catch (_) {
          // Keep original uri if fetch fails
          coverUrl = campaignCover?.uri || null;
        }
      }

      // Keep previous raised_amount if editing
      const existing = readFundCampaignsLocal().find(c => String(c.id) === String(editingCampaignId));
      const payload = {
        id: editingCampaignId || `local-fund-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        user_id: user.id,
        type: campaignComposeType,
        title,
        description: description || '',
        goal_amount: goal || 0,
        raised_amount: existing?.raised_amount || 0,
        cover_url: coverUrl,
        status: asStatus, // draft | published
        ends_at: endsIso,
        created_at: existing?.created_at || now,
        updated_at: now,
        approved: asStatus === 'published',
        author: {
          display_name: profile?.display_name || 'VAYPE User',
          username: profile?.username || 'user',
          avatar_url: profile?.avatar_url || null,
        },
      };

      // Always mirror to local storage first (Long Reads pattern)
      const localAll = readFundCampaignsLocal().filter(c => String(c.id) !== String(payload.id));
      localAll.unshift(payload);
      writeFundCampaignsLocal(localAll);

      // Cloud save — strip client-only fields (author, status_resolved, etc.)
      try {
        const isLocalId = String(payload.id).startsWith('local-');
        const dbRow = {
          user_id: payload.user_id,
          type: payload.type,
          title: payload.title,
          description: payload.description,
          goal_amount: payload.goal_amount,
          raised_amount: payload.raised_amount || 0,
          cover_url: payload.cover_url,
          status: payload.status,
          ends_at: payload.ends_at,
          created_at: payload.created_at,
          updated_at: payload.updated_at,
          approved: payload.approved,
        };
        if (!isLocalId) dbRow.id = payload.id;

        let saved = null;
        if (isLocalId) {
          const { data, error } = await supabase
            .from('fund_campaigns')
            .insert(dbRow)
            .select()
            .maybeSingle();
          if (error) throw error;
          saved = data;
        } else {
          const { data, error } = await supabase
            .from('fund_campaigns')
            .upsert(dbRow)
            .select()
            .maybeSingle();
          if (error) throw error;
          saved = data;
        }

        if (saved?.id) {
          const oldId = payload.id;
          payload.id = saved.id;
          const refreshed = readFundCampaignsLocal()
            .filter(c => String(c.id) !== String(oldId) && String(c.id) !== String(saved.id));
          refreshed.unshift(payload);
          writeFundCampaignsLocal(refreshed);
        }
      } catch (cloudErr) {
        // Local save still succeeded; cloud may need RLS/table columns
        console.warn('fund_campaigns cloud save failed', cloudErr?.message || cloudErr);
      }

      // Update in-memory lists
      if (asStatus === 'draft') {
        setFundDrafts(localAll.filter(c => c.status === 'draft' && c.user_id === user.id));
        setFundProjects(prev => prev.filter(c => String(c.id) !== String(payload.id)));
        setFundDonations(prev => prev.filter(c => String(c.id) !== String(payload.id)));
      } else {
        setFundDrafts(localAll.filter(c => c.status === 'draft' && c.user_id === user.id));
        if (payload.type === 'project') {
          setFundProjects(prev => [payload, ...prev.filter(c => String(c.id) !== String(payload.id))]);
        } else {
          setFundDonations(prev => [payload, ...prev.filter(c => String(c.id) !== String(payload.id))]);
        }
      }

      Alert.alert(
        asStatus === 'published' ? 'Published' : 'Draft saved',
        asStatus === 'published'
          ? 'Your campaign is live under Featured.'
          : 'Draft saved. Open Drafts to edit or publish anytime.',
      );
      setEditingCampaignId(null);
      if (asStatus === 'published') {
        setFundTab(payload.type === 'project' ? 'Projects' : 'Donations');
        setScreen('VaypeFund');
        loadFundCampaigns(payload.type);
      } else {
        loadFundDrafts();
        setScreen('FundDrafts');
      }
    } catch (e) {
      Alert.alert('Unable to save', e?.message || 'Please try again.');
    } finally {
      setCampaignPublishing(false);
    }
  };

  const openCreateArticle = () => {
    setEditingArticleId(null);
    setArticleComposeTitle('');
    setArticleComposeExcerpt('');
    setArticleComposeBody('');
    setArticleComposeCover(null);
    setScreen('CreateArticle');
  };

  const openEditArticle = (article) => {
    if (!article) return;
    setEditingArticleId(article.id);
    setArticleComposeTitle(article.title || '');
    setArticleComposeExcerpt(article.excerpt || '');
    setArticleComposeBody(article.body || '');
    setArticleComposeCover(article.cover_url ? { uri: article.cover_url } : null);
    setScreen('CreateArticle');
  };

  const publishDraftArticle = async (article) => {
    if (!user?.id || !article?.id || articlePublishing) return;
    setArticlePublishing(true);
    const now = new Date().toISOString();
    try {
      let cloudOk = false;
      if (!String(article.id).startsWith('local-') && !String(article.id).startsWith('tmp-')) {
        const { error } = await supabase.from('articles')
          .update({ status: 'published', updated_at: now })
          .eq('id', article.id)
          .eq('user_id', user.id);
        if (!error) cloudOk = true;
        else console.log('publishDraftArticle', error.message);
      }

      const published = {
        ...article,
        status: 'published',
        updated_at: now,
        user_id: user.id,
      };
      const localList = readLocalArticles()
        .filter(a => a.id !== article.id)
        .concat([published]);
      writeLocalArticles(localList);

      const decorated = withAuthor(published);
      setArticleDrafts(prev => prev.filter(a => a.id !== article.id));
      setLongReadsArticles(prev => [decorated, ...prev.filter(a => a.id !== decorated.id)]);
      setProfileArticles(prev => [decorated, ...prev.filter(a => a.id !== decorated.id)]);

      Alert.alert(
        'Published',
        cloudOk
          ? 'Your Long Read is live.'
          : 'Published on this device. Profile → Long Reads and the feed will show it.',
      );
      setScreen('LongReads');
      loadLongReads(longReadsTab);
      loadProfileArticles(user.id);
      loadArticleDrafts();
    } catch (e) {
      Alert.alert('Publish failed', e?.message || 'Please try again.');
    } finally {
      setArticlePublishing(false);
    }
  };

  const pickArticleCover = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Permission needed', 'Please allow VAYPE to access your photo library.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.[0]?.uri) return;
      const asset = result.assets[0];
      setArticleComposeCover({
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName || null,
      });
    } catch (e) {
      Alert.alert('Unable to select image', e.message || 'Please try again.');
    }
  };

  const saveArticle = async (status) => {
    if (!user?.id || articlePublishing) return;
    const title = articleComposeTitle.trim();
    const body = articleComposeBody.trim();
    if (!title) {
      Alert.alert('Title required', 'Give your article a title.');
      return;
    }
    if (!body) {
      Alert.alert('Body required', 'Write your article before saving.');
      return;
    }
    setArticlePublishing(true);
    const now = new Date().toISOString();
    let coverUrl = articleComposeCover?.uri || null;

    try {
      // Cover upload is best-effort (storage may fail)
      if (articleComposeCover?.uri && !String(articleComposeCover.uri).startsWith('http')) {
        try {
          const response = await fetch(articleComposeCover.uri);
          const blob = await response.blob();
          const ext = (articleComposeCover.fileName?.split('.').pop() || 'jpg')
            .toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
          const path = `${user.id}/articles/${Date.now()}.${ext}`;
          const { error: uploadError } = await supabase.storage
            .from('post-media').upload(path, blob, {
              contentType: articleComposeCover.mimeType || 'image/jpeg',
              upsert: false,
            });
          if (!uploadError) {
            const { data: publicData } = supabase.storage.from('post-media').getPublicUrl(path);
            coverUrl = publicData.publicUrl;
          }
        } catch (uploadErr) {
          console.log('article cover upload', uploadErr?.message);
        }
      }

      // Minimal core fields first (avoids errors if optional columns differ)
      const corePayload = {
        user_id: user.id,
        title,
        body,
        status,
      };
      const fullPayload = {
        ...corePayload,
        excerpt: articleComposeExcerpt.trim() || body.slice(0, 160),
        cover_url: coverUrl,
        read_minutes: estimateReadMinutes(body),
        like_count: 0,
      };

      let saved = null;
      let usedLocal = false;
      let dbErrorMsg = '';
      const isEdit = Boolean(editingArticleId);

      const tryInsert = async (payload) => {
        // Prefer returning row; if RLS blocks SELECT after INSERT, still succeed
        const withSelect = await supabase.from('articles').insert(payload).select('*').maybeSingle();
        if (!withSelect.error && withSelect.data) return withSelect.data;
        if (withSelect.error) {
          // Retry insert without select (some RLS setups allow insert only)
          const bare = await supabase.from('articles').insert(payload);
          if (!bare.error) {
            return { id: bare.data?.[0]?.id || `tmp-${Date.now()}`, ...payload, created_at: now, updated_at: now };
          }
          throw withSelect.error || bare.error;
        }
        // Insert succeeded but no row returned — synthesize
        return { id: `tmp-${Date.now()}`, ...payload, created_at: now, updated_at: now };
      };

      const tryUpdate = async (id, payload) => {
        const res = await supabase.from('articles')
          .update({ ...payload, updated_at: now })
          .eq('id', id)
          .eq('user_id', user.id)
          .select('*')
          .maybeSingle();
        if (!res.error && res.data) return res.data;
        if (!res.error) return { id, ...payload, updated_at: now };
        throw res.error;
      };

      try {
        if (isEdit) {
          try {
            // Local-only ids stay local
            if (String(editingArticleId).startsWith('local-') || String(editingArticleId).startsWith('tmp-')) {
              throw new Error('local-only');
            }
            try {
              saved = await tryUpdate(editingArticleId, fullPayload);
            } catch (fullErr) {
              dbErrorMsg = fullErr?.message || String(fullErr);
              saved = await tryUpdate(editingArticleId, corePayload);
              saved = {
                ...saved,
                excerpt: fullPayload.excerpt,
                cover_url: coverUrl,
                read_minutes: fullPayload.read_minutes,
              };
            }
          } catch (dbErr) {
            dbErrorMsg = dbErr?.message || dbErrorMsg || String(dbErr);
            usedLocal = true;
            saved = {
              id: editingArticleId,
              ...fullPayload,
              user_id: user.id,
              created_at: now,
              updated_at: now,
            };
          }
        } else {
          try {
            try {
              saved = await tryInsert(fullPayload);
            } catch (fullErr) {
              console.log('saveArticle full payload failed', fullErr?.message || fullErr);
              dbErrorMsg = fullErr?.message || String(fullErr);
              saved = await tryInsert(corePayload);
              saved = {
                ...saved,
                excerpt: fullPayload.excerpt,
                cover_url: coverUrl,
                read_minutes: fullPayload.read_minutes,
                like_count: 0,
              };
            }
          } catch (dbErr) {
            console.log('saveArticle db', dbErr?.message || dbErr);
            dbErrorMsg = dbErr?.message || dbErrorMsg || String(dbErr);
            usedLocal = true;
            saved = {
              id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              ...fullPayload,
              created_at: now,
              updated_at: now,
            };
          }
        }
      } catch (outer) {
        usedLocal = true;
        saved = {
          id: editingArticleId || `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ...fullPayload,
          created_at: now,
          updated_at: now,
        };
      }

      // Always mirror to local storage so Profile / Drafts stay in sync
      const localList = readLocalArticles().filter(a => a.id !== saved.id);
      localList.unshift({ ...saved, user_id: user.id });
      writeLocalArticles(localList);

      const decorated = withAuthor({ ...saved, user_id: user.id });

      if (status === 'draft') {
        setArticleDrafts(prev => [decorated, ...prev.filter(a => a.id !== decorated.id)]);
      } else {
        setArticleDrafts(prev => prev.filter(a => a.id !== decorated.id));
        setLongReadsArticles(prev => [decorated, ...prev.filter(a => a.id !== decorated.id)]);
      }
      setProfileArticles(prev => [decorated, ...prev.filter(a => a.id !== decorated.id)]);

      const rlsHint = /policy|permission|rls|row-level/i.test(dbErrorMsg)
        ? '\n\nSupabase blocked the write (RLS). Run the policies SQL in the chat reply.'
        : (dbErrorMsg ? `\n\nDB note: ${dbErrorMsg}` : '');

      Alert.alert(
        status === 'published' ? 'Published' : 'Draft saved',
        (status === 'published'
          ? (usedLocal
            ? 'Saved on this device. Open Profile → Long Reads to see it.'
            : 'Your Long Read is live.')
          : (usedLocal
            ? 'Draft saved. Open it anytime from Drafts.'
            : 'Draft saved. Open Drafts to edit or publish.'))
        + rlsHint,
      );

      setEditingArticleId(null);
      await loadProfileArticles(user.id);
      await loadArticleDrafts();
      if (status === 'published') {
        setProfileTab('Long Reads');
        setScreen('Profile');
        loadLongReads(longReadsTab);
      } else {
        // Drafts live on the Drafts page (header button in Long Reads)
        setScreen('ArticleDrafts');
      }
      return saved;
    } catch (e) {
      console.log('saveArticle', e);
      Alert.alert('Unable to save', e?.message || 'Please try again.');
    } finally {
      setArticlePublishing(false);
    }
  };

  // Persist engagement locally so like/bookmark survive reloads even if RLS blocks tables
  const engagementKey = useCallback((kind) => (
    user?.id ? `vaype_article_${kind}_${user.id}` : `vaype_article_${kind}`
  ), [user?.id]);

  const readEngagementIds = useCallback((kind) => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(engagementKey(kind));
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch (_) {
      return [];
    }
  }, [engagementKey]);

  const writeEngagementIds = useCallback((kind, ids) => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(engagementKey(kind), JSON.stringify([...new Set(ids.map(String))]));
    } catch (_) {}
  }, [engagementKey]);

  const readLocalComments = useCallback((articleId) => {
    try {
      if (typeof localStorage === 'undefined') return [];
      const raw = localStorage.getItem(`vaype_article_comments_${articleId}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }, []);

  const writeLocalComments = useCallback((articleId, rows) => {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(`vaype_article_comments_${articleId}`, JSON.stringify(rows || []));
    } catch (_) {}
  }, []);

  // Hydrate liked/bookmarked ids once user is known
  useEffect(() => {
    if (!user?.id) return;
    const liked = readEngagementIds('likes');
    const bookmarks = readEngagementIds('bookmarks');
    if (liked.length) setArticleLikedIds(prev => [...new Set([...prev.map(String), ...liked])]);
    if (bookmarks.length) setArticleBookmarkedIds(prev => [...new Set([...prev.map(String), ...bookmarks])]);
  }, [user?.id, readEngagementIds]);

  const openArticle = async (article) => {
    const likedIds = readEngagementIds('likes');
    const bmIds = readEngagementIds('bookmarks');
    const liked = Boolean(article.liked) || likedIds.includes(String(article.id)) || articleLikedIds.map(String).includes(String(article.id));
    const bookmarked = Boolean(article.bookmarked) || bmIds.includes(String(article.id)) || articleBookmarkedIds.map(String).includes(String(article.id));
    let wasReposted = Boolean(article.reposted);
    try {
      if (typeof localStorage !== 'undefined' && user?.id) {
        const raw = localStorage.getItem(`vaype_article_reposts_${user.id}`);
        const list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list) && list.some(a => String(a.id) === String(article.id))) {
          wasReposted = true;
        }
      }
    } catch (_) {}
    const hydrated = {
      ...article,
      liked,
      bookmarked,
      likeCount: Math.max(0, Number(article.likeCount || article.like_count || 0)),
      commentCount: Math.max(0, Number(article.commentCount || 0)),
      repostCount: Math.max(0, Number(article.repostCount || 0)),
      reposted: wasReposted,
    };
    setSelectedArticle(hydrated);
    setArticleCommentText('');
    setScreen('ArticleReader');

    // Prefer server engagement state when available
    try {
      if (user?.id && article?.id && !String(article.id).startsWith('local-')) {
        const [myLike, myBm] = await Promise.all([
          supabase.from('article_likes').select('article_id').eq('article_id', article.id).eq('user_id', user.id).maybeSingle(),
          supabase.from('article_bookmarks').select('article_id').eq('article_id', article.id).eq('user_id', user.id).maybeSingle(),
        ]);
        const serverLiked = Boolean(myLike.data);
        const serverBm = Boolean(myBm.data);
        setSelectedArticle(cur => cur && cur.id === article.id ? {
          ...cur,
          liked: serverLiked || liked,
          bookmarked: serverBm || bookmarked,
        } : cur);
        if (serverLiked) {
          setArticleLikedIds(ids => {
            const next = [...new Set([...ids.map(String), String(article.id)])];
            writeEngagementIds('likes', next);
            return next;
          });
        }
        if (serverBm) {
          setArticleBookmarkedIds(ids => {
            const next = [...new Set([...ids.map(String), String(article.id)])];
            writeEngagementIds('bookmarks', next);
            return next;
          });
        }
      }
    } catch (_) {}

    // Comments: merge server + local
    const localComments = readLocalComments(article.id);
    try {
      const { data, error } = await supabase.from('article_comments')
        .select('*').eq('article_id', article.id)
        .order('created_at', { ascending: true }).limit(80);
      if (error) throw error;
      const rows = data || [];
      const uids = [...new Set(rows.map(r => r.user_id))];
      let profileMap = {};
      if (uids.length) {
        const { data: profiles } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url').in('id', uids);
        const __subMap = await fetchSubscriptionPlans((profiles || []).map(p => p.id));
      (profiles || []).forEach(p => { profileMap[p.id] = { ...p, subscription_plan: __subMap[p.id] || null }; });
      }
      const remote = rows.map(r => ({
        ...r,
        author: profileMap[r.user_id] || { display_name: 'User', username: 'user' },
      }));
      const map = new Map();
      [...localComments, ...remote].forEach(c => { if (c?.id) map.set(String(c.id), c); });
      const merged = [...map.values()].sort((a, b) => (
        new Date(a.created_at || 0) - new Date(b.created_at || 0)
      ));
      setArticleComments(merged);
      setSelectedArticle(cur => cur && cur.id === article.id
        ? { ...cur, commentCount: merged.length }
        : cur);
    } catch (_) {
      setArticleComments(localComments);
      setSelectedArticle(cur => cur && cur.id === article.id
        ? { ...cur, commentCount: localComments.length }
        : cur);
    }
  };

  const toggleArticleLike = async (article) => {
    if (!user?.id || !article?.id) return;
    const id = String(article.id);
    // Source of truth: persisted liked ids (prevents re-liking after reopen)
    const persisted = readEngagementIds('likes');
    const was = persisted.includes(id)
      || articleLikedIds.map(String).includes(id)
      || Boolean(article.liked);
    const nextLiked = !was;
    const baseCount = Math.max(0, Number(article.likeCount || article.like_count || 0));
    // If UI said unliked but persisted says liked, sync count carefully
    const patch = (a) => {
      if (String(a.id) !== id) return a;
      const current = Math.max(0, Number(a.likeCount || a.like_count || 0));
      return {
        ...a,
        liked: nextLiked,
        likeCount: nextLiked
          ? (was ? current : current + 1)
          : Math.max(0, current - (was ? 1 : 0)),
      };
    };

    setLongReadsArticles(list => list.map(patch));
    setProfileArticles(list => list.map(patch));
    setSelectedArticle(cur => (cur && String(cur.id) === id ? patch(cur) : cur));

    const nextIds = nextLiked
      ? [...new Set([...persisted, id])]
      : persisted.filter(x => x !== id);
    setArticleLikedIds(nextIds);
    writeEngagementIds('likes', nextIds);

    try {
      if (!id.startsWith('local-') && !id.startsWith('tmp-')) {
        if (was) {
          await supabase.from('article_likes').delete()
            .eq('article_id', article.id).eq('user_id', user.id);
          // best-effort decrement
          await supabase.from('articles').update({
            like_count: Math.max(0, baseCount - 1),
          }).eq('id', article.id);
        } else {
          // Upsert-like behavior: ignore duplicate
          const { error } = await supabase.from('article_likes').insert({
            article_id: article.id, user_id: user.id,
          });
          if (error && !/duplicate|unique|already/i.test(error.message || '')) {
            throw error;
          }
          if (!error) {
            await supabase.from('articles').update({
              like_count: baseCount + 1,
            }).eq('id', article.id);
          }
        }
      }
    } catch (e) {
      console.log('toggleArticleLike', e?.message);
      // Keep local state — engagement still works offline / without RLS
    }
  };

  const toggleArticleBookmark = async (article) => {
    if (!user?.id || !article?.id) return;
    const id = String(article.id);
    const persisted = readEngagementIds('bookmarks');
    const was = persisted.includes(id)
      || articleBookmarkedIds.map(String).includes(id)
      || Boolean(article.bookmarked);
    const next = !was;
    const patch = (a) => String(a.id) !== id ? a : { ...a, bookmarked: next };

    setLongReadsArticles(list => list.map(patch));
    setProfileArticles(list => list.map(patch));
    setSelectedArticle(cur => (cur && String(cur.id) === id ? patch(cur) : cur));

    const nextIds = next
      ? [...new Set([...persisted, id])]
      : persisted.filter(x => x !== id);
    setArticleBookmarkedIds(nextIds);
    writeEngagementIds('bookmarks', nextIds);

    try {
      if (!id.startsWith('local-') && !id.startsWith('tmp-')) {
        if (was) {
          await supabase.from('article_bookmarks').delete()
            .eq('article_id', article.id).eq('user_id', user.id);
        } else {
          const { error } = await supabase.from('article_bookmarks').insert({
            article_id: article.id, user_id: user.id,
          });
          if (error && !/duplicate|unique|already/i.test(error.message || '')) {
            throw error;
          }
        }
      }
    } catch (e) {
      console.log('toggleArticleBookmark', e?.message);
    }
  };

  const shareArticle = async (article) => {
    if (!article) return;
    const title = (article.title || 'Long Read').trim();
    const author = article.author || {};
    const name = author.display_name || author.username || 'VAYPE';
    const handle = author.username ? `@${author.username}` : '';
    const header = handle ? `${name} (${handle})` : name;
    const excerpt = (article.excerpt || '').trim();
    const link = `${SHARE_ORIGIN}/article/${article.id}`;
    const body = excerpt ? `“${excerpt}”\n\n` : '';
    const message = `${header}\n${title}\n${body}${link}`;
    try {
      await Share.share({
        message,
        title,
        url: link,
      });
    } catch (e) {
      console.log('shareArticle', e?.message);
    }
  };

  // Local store of articles the user reposted → surface in Long Reads → For You
  const readRepostedArticles = useCallback(() => {
    try {
      if (typeof localStorage === 'undefined' || !user?.id) return [];
      const raw = localStorage.getItem(`vaype_article_reposts_${user.id}`);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }, [user?.id]);

  const writeRepostedArticles = useCallback((list) => {
    try {
      if (typeof localStorage === 'undefined' || !user?.id) return;
      // Store a slim serializable copy (avoid huge/circular objects)
      const slim = (list || []).map(a => ({
        id: a.id,
        user_id: a.user_id,
        title: a.title,
        excerpt: a.excerpt || (a.body || '').slice(0, 160),
        body: a.body,
        cover_url: a.cover_url || null,
        status: 'published',
        created_at: a.created_at,
        reposted_at: a.reposted_at || new Date().toISOString(),
        reposted: true,
        reposted_by_me: true,
        likeCount: a.likeCount || a.like_count || 0,
        commentCount: a.commentCount || 0,
        repostCount: a.repostCount || a.repost_count || 0,
        readMinutes: a.readMinutes || a.read_minutes || estimateReadMinutes(a.body),
        author: {
          display_name: a.author?.display_name || 'VAYPE User',
          username: a.author?.username || 'user',
          avatar_url: a.author?.avatar_url || null,
          subscription_plan: a.author?.subscription_plan || mySubscriptionPlan || null,
        },
      }));
      localStorage.setItem(`vaype_article_reposts_${user.id}`, JSON.stringify(slim));
    } catch (_) {}
  }, [user?.id]);

  // Hydrate reposted articles when user loads
  useEffect(() => {
    if (!user?.id) return;
    const stored = readRepostedArticles();
    if (stored.length) {
      repostedArticlesRef.current = stored;
      setRepostedArticles(stored);
    }
  }, [user?.id, readRepostedArticles]);

  // Merge any list with my reposts (ref is always up to date — safe during async loads)
  const mergeRepostsIntoList = useCallback((baseList = []) => {
    const fromRef = repostedArticlesRef.current || [];
    let fromStorage = [];
    try {
      if (typeof localStorage !== 'undefined' && user?.id) {
        const raw = localStorage.getItem(`vaype_article_reposts_${user.id}`);
        const list = raw ? JSON.parse(raw) : [];
        if (Array.isArray(list)) fromStorage = list;
      }
    } catch (_) {}
    const reposts = [...fromRef, ...fromStorage];
    if (!reposts.length && !(baseList || []).length) return baseList || [];
    const map = new Map();
    (baseList || []).forEach(a => {
      if (a?.id != null) map.set(String(a.id), { ...a });
    });
    reposts.forEach(a => {
      if (a?.id == null) return;
      const id = String(a.id);
      const prev = map.get(id);
      map.set(id, {
        ...(prev || {}),
        ...a,
        reposted: true,
        status: 'published',
      });
    });
    return [...map.values()].sort((a, b) => {
      const ar = a.reposted && a.reposted_at ? new Date(a.reposted_at).getTime() : 0;
      const br = b.reposted && b.reposted_at ? new Date(b.reposted_at).getTime() : 0;
      if (ar !== br) return br - ar;
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    });
  }, [user?.id]);

  const repostArticle = async (article) => {
    if (!user?.id || !article?.id) return;
    // Own articles can still be "reposted" into Long Reads → For You (boost/share)

    const idStr = String(article.id);
    const already = (repostedArticlesRef.current || []).some(a => String(a.id) === idStr)
      || article.reposted;
    if (already) {
      // Still force UI to show it on For You
      setLongReadsTab('For You');
      setLongReadsArticles(prev => {
        const merged = mergeRepostsIntoList(prev || []);
        longReadsLenRef.current = merged.length;
        return merged;
      });
      setScreen('LongReads');
      Alert.alert('Already reposted', 'This article is already in Long Reads → For You.');
      return;
    }

    const repostedEntry = {
      id: article.id,
      user_id: article.user_id,
      title: article.title || 'Untitled',
      excerpt: article.excerpt || (article.body || '').slice(0, 160),
      body: article.body || '',
      cover_url: article.cover_url || null,
      status: 'published',
      created_at: article.created_at || new Date().toISOString(),
      reposted_at: new Date().toISOString(),
      reposted: true,
      reposted_by_me: true,
      likeCount: Number(article.likeCount || article.like_count || 0),
      commentCount: Number(article.commentCount || 0),
      repostCount: Number(article.repostCount || article.repost_count || 0) + 1,
      readMinutes: article.readMinutes || article.read_minutes || estimateReadMinutes(article.body),
      author: {
        display_name: article.author?.display_name || 'VAYPE User',
        username: article.author?.username || 'user',
        avatar_url: article.author?.avatar_url || null,
      },
    };

    // Sync ref FIRST so any in-flight loadLongReads merges this
    const nextReposts = [
      repostedEntry,
      ...(repostedArticlesRef.current || []).filter(a => String(a.id) !== idStr),
    ];
    repostedArticlesRef.current = nextReposts;
    setRepostedArticles(nextReposts);
    writeRepostedArticles(nextReposts);

    const patch = (a) => String(a.id) !== idStr ? a : {
      ...a,
      reposted: true,
      repostCount: (a.repostCount || 0) + 1,
    };
    setSelectedArticle(cur => (cur && String(cur.id) === idStr ? patch(cur) : cur));
    setProfileArticles(list => list.map(patch));

    // Force For You list with this article on top (no dependency on async load)
    setLongReadsTab('For You');
    setLongReadsLoading(false);
    setLongReadsArticles(prev => {
      const merged = mergeRepostsIntoList([repostedEntry, ...(prev || [])]);
      longReadsLenRef.current = merged.length;
      return merged;
    });
    setScreen('LongReads');

    try {
      if (!idStr.startsWith('local-') && !idStr.startsWith('tmp-')) {
        await supabase.from('articles').update({
          repost_count: Number(article.repostCount || article.repost_count || 0) + 1,
        }).eq('id', article.id);
      }
    } catch (e) {
      console.log('repostArticle cloud', e?.message);
    }
  };

  const sendArticleComment = async () => {
    if (!user?.id || !selectedArticle?.id || !articleCommentText.trim()) return;
    const content = articleCommentText.trim();
    const articleId = selectedArticle.id;
    setArticleCommentText('');

    const localRow = {
      id: `local-c-${Date.now()}`,
      article_id: articleId,
      user_id: user.id,
      content,
      created_at: new Date().toISOString(),
      author: {
        display_name: profile?.display_name || 'You',
        username: profile?.username || 'user',
        avatar_url: profile?.avatar_url,
      },
    };

    // Optimistic UI
    setArticleComments(c => [...c, localRow]);
    setSelectedArticle(a => a ? { ...a, commentCount: (a.commentCount || 0) + 1 } : a);

    try {
      if (!String(articleId).startsWith('local-') && !String(articleId).startsWith('tmp-')) {
        const { data, error } = await supabase.from('article_comments').insert({
          article_id: articleId,
          user_id: user.id,
          content,
        }).select().single();
        if (error) throw error;
        const row = {
          ...data,
          author: {
            display_name: profile?.display_name || 'You',
            username: profile?.username || 'user',
            avatar_url: profile?.avatar_url,
          },
        };
        setArticleComments(c => c.map(x => x.id === localRow.id ? row : x));
        const nextLocal = readLocalComments(articleId).filter(x => x.id !== localRow.id).concat([row]);
        writeLocalComments(articleId, nextLocal);
        return;
      }
      throw new Error('local-article');
    } catch (e) {
      // Keep local comment so it still works without cloud tables/RLS
      const nextLocal = readLocalComments(articleId).concat([localRow]);
      writeLocalComments(articleId, nextLocal);
      console.log('sendArticleComment fallback', e?.message);
    }
  };

  // Create an activity notification for another user.
  const createNotification = async ({ recipientId, type, postId = null, message }) => {
    if (!user?.id || !recipientId || recipientId === user.id) return;
    try {
      // Prevent double count (client + DB trigger, or double-tap)
      let q = supabase.from('notifications')
        .select('id')
        .eq('recipient_id', recipientId)
        .eq('actor_id', user.id)
        .eq('type', type)
        .gte('created_at', new Date(Date.now() - 2 * 60 * 1000).toISOString())
        .limit(1);
      if (postId) q = q.eq('post_id', postId);
      const { data: existing } = await q;
      if (existing && existing.length) return;

      const { error } = await supabase.from('notifications').insert({
        recipient_id: recipientId, actor_id: user.id, type, post_id: postId, message, is_read: false,
      });
      if (error) console.log('Create notification:', error.message);
    } catch (error) {
      console.log('Create notification:', error.message);
    }
  };

  // silent=true → background refresh (no spinner). Skip setState when data unchanged
  // so the Notifications screen does not blink every few seconds.
  const loadNotifications = useCallback(async (opts = {}) => {
    const silent = opts === true || opts?.silent === true;
    if (!user?.id) return;
    if (!silent) setNotificationsLoading(true);

    try {
      const { data, error } = await supabase.from('notifications')
        .select('*').eq('recipient_id', user.id)
        .order('created_at', { ascending: false }).limit(50);
      if (error) throw error;

      const rows = data || [];
      const sig = rows.map(n => `${n.id}:${n.is_read ? 1 : 0}`).join('|');
      const unreadCount = rows.filter(n => !n.is_read).length;

      if (sig === notificationsSigRef.current) {
        setUnreadNotifications(prev => (prev === unreadCount ? prev : unreadCount));
        return;
      }
      notificationsSigRef.current = sig;

      const actorIds = [...new Set(rows.map(n => n.actor_id).filter(Boolean))];
      let actorMap = {};

      if (actorIds.length) {
        const { data: actors, error: actorError } = await supabase
          .from('profiles').select('id,username,display_name,avatar_url')
          .in('id', actorIds);
        if (actorError) console.log('Notification actors:', actorError.message);
        (actors || []).forEach(actor => {
          if (actor?.id != null) actorMap[String(actor.id)] = actor;
        });
      }

      const enriched = rows.map(n => ({
        ...n,
        actor: actorMap[String(n.actor_id)] || {
          display_name: 'VAYPE User', username: 'user',
        },
      }));

      setNotifications(enriched);
      setUnreadNotifications(unreadCount);
    } catch (error) {
      console.log('Notifications error:', error.message);
    } finally {
      if (!silent) setNotificationsLoading(false);
    }
  }, [user?.id]);

  const markNotificationRead = async notificationId => {
    if (!user?.id || !notificationId) return;

    setNotifications(current => {
      const next = current.map(n =>
        n.id === notificationId ? { ...n, is_read: true } : n
      );
      notificationsSigRef.current = next.map(n => `${n.id}:${n.is_read ? 1 : 0}`).join('|');
      return next;
    });
    setUnreadNotifications(current => Math.max(0, current - 1));

    const { error } = await supabase.from('notifications')
      .update({ is_read: true }).eq('id', notificationId)
      .eq('recipient_id', user.id);

    if (error) {
      console.log('Mark notification read:', error.message);
      notificationsSigRef.current = '';
      loadNotifications({ silent: true });
    }
  };

  const markAllNotificationsRead = async () => {
    if (!user?.id || unreadNotifications === 0) return;

    setNotifications(current => {
      const next = current.map(n => ({ ...n, is_read: true }));
      notificationsSigRef.current = next.map(n => `${n.id}:1`).join('|');
      return next;
    });
    setUnreadNotifications(0);

    const { error } = await supabase.from('notifications')
      .update({ is_read: true }).eq('recipient_id', user.id)
      .eq('is_read', false);

    if (error) {
      console.log('Mark all notifications:', error.message);
      notificationsSigRef.current = '';
      loadNotifications({ silent: true });
    }
  };

  const loadPeople = async (ownerId, type, returnScreen = screen) => {
    if (!ownerId) return;

    setPeopleOwnerId(ownerId);
    setPeopleTitle(type);
    setPeopleReturnScreen(returnScreen);
    setPeople([]);
    setPeopleLoading(true);
    setScreen('People');

    try {
      const isFollowers = type === 'Followers';
      const { data, error } = await supabase.from('follows')
        .select(isFollowers ? 'follower_id' : 'following_id')
        .eq(isFollowers ? 'following_id' : 'follower_id', ownerId);
      if (error) throw error;

      const ids = [...new Set((data || []).map(row =>
        isFollowers ? row.follower_id : row.following_id
      ).filter(Boolean))];

      if (!ids.length) {
        setPeople([]);
        return;
      }

      const { data: profiles, error: profileError } = await supabase
        .from('profiles').select('id,username,display_name,avatar_url,bio')
        .in('id', ids);
      if (profileError) throw profileError;

      const map = {};
      const __subMap2 = await fetchSubscriptionPlans((profiles || []).map(p => p.id));
      (profiles || []).forEach(p => { map[p.id] = { ...p, subscription_plan: __subMap2[p.id] || null }; });
      setPeople(ids.map(id => map[id]).filter(Boolean));
    } catch (error) {
      console.log('People list error:', error.message);
      Alert.alert('Unable to load list', error.message);
    } finally {
      setPeopleLoading(false);
    }
  };

  const openUserProfile = async targetUserId => {
    if (!targetUserId) return;
    if (targetUserId === user?.id) {
      setScreen('Profile');
      setWebPath(profile?.username ? `/@${profile.username}` : '/profile');
      return;
    }

    setViewedUserId(targetUserId);
    setViewedProfile(null);
    setPublicPosts([]);
    setPublicProfileLoading(true);
    setScreen('PublicProfile');

    try {
      const [profileResult, postsResult, followersResult, followingResult] =
        await Promise.all([
          supabase.from('profiles').select('*').eq('id', targetUserId).maybeSingle(),
          supabase.from('posts').select('*').eq('user_id', targetUserId)
            .is('parent_post_id', null)
            .order('created_at', { ascending: false }).limit(50),
          supabase.from('follows').select('follower_id', { count: 'exact', head: true })
            .eq('following_id', targetUserId),
          supabase.from('follows').select('following_id', { count: 'exact', head: true })
            .eq('follower_id', targetUserId),
        ]);

      if (profileResult.error) throw profileResult.error;
      if (postsResult.error) throw postsResult.error;
      if (!profileResult.data) {
        Alert.alert('Profile unavailable', 'This profile could not be found.');
        setScreen('Home');
        return;
      }

      // Attach Plus/Pro plan for verified badge on public profile
      let pubPlan = null;
      try {
        const { data: sub } = await supabase
          .from('user_subscriptions')
          .select('plan, status, current_period_end')
          .eq('user_id', targetUserId)
          .maybeSingle();
        if (sub && sub.status === 'active' && (sub.plan === 'plus' || sub.plan === 'pro')) {
          const stillValid = !sub.current_period_end || new Date(sub.current_period_end) > new Date();
          if (stillValid) pubPlan = sub.plan;
        }
      } catch (_) {}
      setViewedProfile({ ...profileResult.data, subscription_plan: pubPlan });
      setProfileCounts({
        followers: followersResult.count || 0,
        following: followingResult.count || 0,
      });

      // Community posts only appear in Communities (side nav), not on public profiles
      const rows = (postsResult.data || []).filter(p => !p.community_id && !p.community?.id);
      const ids = rows.map(p => p.id);
      const { data: authorRows } = await supabase.from('profiles')
        .select('id,username,display_name,avatar_url').eq('id', targetUserId);

      const author = authorRows?.[0] || profileResult.data;
      let likes = [];
      let myLikes = [];
      let repliesRows = [];
      let repostRows = [];

      if (ids.length) {
        const results = await Promise.all([
          supabase.from('likes').select('post_id').in('post_id', ids),
          supabase.from('likes').select('post_id').eq('user_id', user.id).in('post_id', ids),
          supabase.from('posts').select('id,parent_post_id').in('parent_post_id', ids),
          supabase.from('posts').select('repost_of_id').in('repost_of_id', ids),
        ]);
        likes = results[0].data || [];
        myLikes = results[1].data || [];
        repliesRows = results[2].data || [];
        repostRows = results[3].data || [];
      }

      const likeCounts = {};
      likes.forEach(row => { likeCounts[row.post_id] = (likeCounts[row.post_id] || 0) + 1; });
      const replyCounts = {};
      repliesRows.forEach(row => { replyCounts[row.parent_post_id] = (replyCounts[row.parent_post_id] || 0) + 1; });
      const repostCounts = {};
      repostRows.forEach(row => { repostCounts[row.repost_of_id] = (repostCounts[row.repost_of_id] || 0) + 1; });
      const likedIds = myLikes.map(row => row.post_id);

      setPublicPosts(rows.map(post => ({
        ...post,
        author,
        originalPost: null,
        liked: likedIds.includes(post.id),
        bookmarked: false,
        likeCount: likeCounts[post.id] || 0,
        replyCount: replyCounts[post.id] || 0,
        repostCount: repostCounts[post.id] || 0,
        latestComment: null,
      })));
    } catch (error) {
      console.log('Public profile error:', error.message);
      Alert.alert('Unable to load profile', error.message);
    } finally {
      setPublicProfileLoading(false);
    }
  };


  const loadChatLastReadMap = () => {
    try {
      if (typeof localStorage === 'undefined' || !user?.id) {
        return { ...(chatLastReadAtRef.current || {}) };
      }
      const stored = JSON.parse(localStorage.getItem(`vaypee_chat_last_read_${user.id}`) || '{}') || {};
      chatLastReadAtRef.current = { ...stored, ...(chatLastReadAtRef.current || {}) };
      const storedIds = JSON.parse(localStorage.getItem(`vaypee_chat_last_msg_${user.id}`) || '{}') || {};
      chatLastReadMsgIdRef.current = { ...storedIds, ...(chatLastReadMsgIdRef.current || {}) };
      return chatLastReadAtRef.current;
    } catch (_) {
      return { ...(chatLastReadAtRef.current || {}) };
    }
  };

  // Watermark = last *seen message id*. Never use future timestamps.
  const saveChatLastRead = (partnerKey, readAt, lastMessageId = null) => {
    const key = String(partnerKey);
    const at = readAt || new Date().toISOString();
    chatLastReadAtRef.current = { ...(chatLastReadAtRef.current || {}), [key]: at };
    if (lastMessageId != null && lastMessageId !== '') {
      chatLastReadMsgIdRef.current = {
        ...(chatLastReadMsgIdRef.current || {}),
        [key]: String(lastMessageId),
      };
    }
    try {
      if (typeof localStorage !== 'undefined' && user?.id) {
        const storageKey = `vaypee_chat_last_read_${user.id}`;
        const prev = JSON.parse(localStorage.getItem(storageKey) || '{}') || {};
        prev[key] = at;
        localStorage.setItem(storageKey, JSON.stringify(prev));
        if (lastMessageId != null && lastMessageId !== '') {
          const idKey = `vaypee_chat_last_msg_${user.id}`;
          const prevIds = JSON.parse(localStorage.getItem(idKey) || '{}') || {};
          prevIds[key] = String(lastMessageId);
          localStorage.setItem(idKey, JSON.stringify(prevIds));
        }
      }
    } catch (_) {}
    return at;
  };

  const isMessageReadForBadge = (latest, partnerKey) => {
    if (!latest || !user?.id) return true;
    const uid = String(user.id);
    const key = String(partnerKey);
    const receiver = latest.receiver_id != null ? String(latest.receiver_id) : '';
    const sender = latest.sender_id != null ? String(latest.sender_id) : '';
    // Latest tip is from me → no inbound unread for this thread
    if (sender === uid || receiver !== uid) return true;
    if (latest.is_read === true || latest.is_read === 'true' || latest.is_read === 1) return true;
    // Suppress only while actively viewing this partner's chat
    const activeId = activeConversationIdRef.current ? String(activeConversationIdRef.current) : '';
    if (screenRef.current === 'Chat' && activeId && key === activeId) return true;

    loadChatLastReadMap();
    // Primary: message-id watermark. New inbound message ⇒ different id ⇒ unread.
    const readMsgId = chatLastReadMsgIdRef.current?.[key];
    if (latest.id != null) {
      if (readMsgId && String(latest.id) === String(readMsgId)) return true;
      if (readMsgId && String(latest.id) !== String(readMsgId)) return false;
    }
    // Fallback only if we never stored a message id for this partner
    const lastRead = chatLastReadAtRef.current?.[key];
    if (lastRead && latest.created_at) {
      const msgT = new Date(latest.created_at).getTime();
      const readT = new Date(lastRead).getTime();
      if (!Number.isNaN(msgT) && !Number.isNaN(readT) && msgT <= readT) return true;
    }
    return false;
  };

  // Badge = unique partners with inbound unread tip (same partner stays 1)
  const loadConversations = useCallback(async () => {
    if (!user?.id) {
      setConversations([]);
      setUnreadMessages(0);
      return;
    }

    const gen = ++conversationsLoadGenRef.current;

    try {
      const uid = String(user.id);
      const { data: rows, error } = await supabase.from('messages')
        .select('*')
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      if (gen !== conversationsLoadGenRef.current) return;

      const latestByPerson = {};
      (rows || []).forEach(item => {
        const sid = item.sender_id != null ? String(item.sender_id) : '';
        const rid = item.receiver_id != null ? String(item.receiver_id) : '';
        const otherId = sid === uid ? rid : sid;
        if (otherId && otherId !== uid && !latestByPerson[otherId]) {
          latestByPerson[otherId] = item;
        }
      });
      const otherIds = Object.keys(latestByPerson);
      if (!otherIds.length) {
        if (gen === conversationsLoadGenRef.current) {
          setConversations([]);
          setUnreadMessages(0);
        }
        return;
      }

      const { data: profiles, error: profilesError } = await supabase.from('profiles')
        .select('id,username,display_name,avatar_url')
        .in('id', otherIds);
      if (profilesError) throw profilesError;
      if (gen !== conversationsLoadGenRef.current) return;

      const profileMap = {};
      (profiles || []).forEach(item => {
        if (item?.id != null) profileMap[String(item.id)] = item;
      });
      setConversations(otherIds.map(otherId => ({
        id: otherId,
        otherUser: profileMap[otherId] || {
          id: otherId, display_name: 'VAYPE User', username: 'user', avatar_url: null,
        },
        latestMessage: latestByPerson[otherId],
      })));

      loadChatLastReadMap();
      const unreadPartners = new Set();
      otherIds.forEach(oid => {
        if (!isMessageReadForBadge(latestByPerson[oid], oid)) {
          unreadPartners.add(String(oid));
        }
      });
      const nextUnread = unreadPartners.size;
      setUnreadMessages(prev => (prev === nextUnread ? prev : nextUnread));
    } catch (error) {
      console.log('Conversations error:', error.message);
    }
  }, [user?.id]);

  // Clear active chat pointer when leaving Chat
  useEffect(() => {
    if (screen !== 'Chat') {
      activeConversationIdRef.current = null;
    }
  }, [screen]);

  // Live footer badges
  // - Messages: unique unread threads (same partner stays at 1)
  // - Notifications: silent refresh only (no spinner / no 3s blink)
  useEffect(() => {
    if (!user?.id) {
      setUnreadNotifications(0);
      setUnreadMessages(0);
      return undefined;
    }
    try { loadChatLastReadMap(); } catch (_) {}
    loadNotifications({ silent: true });
    loadConversations();

    let channel = null;
    let messagesTimer = null;
    let notifTimer = null;

    const scheduleMessagesRefresh = () => {
      if (messagesTimer) clearTimeout(messagesTimer);
      messagesTimer = setTimeout(() => { loadConversations(); }, 250);
    };

    const scheduleNotifRefresh = () => {
      if (notifTimer) clearTimeout(notifTimer);
      notifTimer = setTimeout(() => { loadNotifications({ silent: true }); }, 400);
    };

    const onInboundMessage = (payload) => {
      try {
        const row = payload?.new || null;
        if (!row) {
          scheduleMessagesRefresh();
          return;
        }
        const uid = String(user.id);
        const receiver = row.receiver_id != null ? String(row.receiver_id) : '';
        const sender = row.sender_id != null ? String(row.sender_id) : '';
        if (receiver !== uid || !sender || sender === uid) {
          scheduleMessagesRefresh();
          return;
        }
        const activeId = activeConversationIdRef.current ? String(activeConversationIdRef.current) : '';
        const viewingThatChat = screenRef.current === 'Chat' && activeId === sender;
        if (viewingThatChat) {
          if (row.id != null) saveChatLastRead(sender, new Date().toISOString(), row.id);
        } else {
          // Thread badge: keep at least 1, never +1 per message
          setUnreadMessages(cur => (cur > 0 ? cur : 1));
        }
      } catch (_) {}
      scheduleMessagesRefresh();
    };

    try {
      channel = supabase
        .channel(`inbox-live-${user.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${user.id}` },
          () => { scheduleNotifRefresh(); }
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${user.id}` },
          onInboundMessage
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'messages', filter: `receiver_id=eq.${user.id}` },
          () => { scheduleMessagesRefresh(); }
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'messages', filter: `sender_id=eq.${user.id}` },
          () => { scheduleMessagesRefresh(); }
        )
        .subscribe((status) => {
          console.log('inbox realtime status', status);
          if (status === 'SUBSCRIBED') {
            scheduleMessagesRefresh();
            scheduleNotifRefresh();
          }
        });
    } catch (e) {
      console.log('inbox realtime', e?.message);
    }

    const messagesPoll = setInterval(() => { loadConversations(); }, 8000);
    const notifPoll = setInterval(() => { loadNotifications({ silent: true }); }, 45000);

    const onVis = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadConversations();
        loadNotifications({ silent: true });
      }
    };
    try {
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    } catch (_) {}

    let appStateSub = null;
    try {
      appStateSub = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          loadConversations();
          loadNotifications({ silent: true });
        }
      });
    } catch (_) {}

    return () => {
      clearInterval(messagesPoll);
      clearInterval(notifPoll);
      if (messagesTimer) clearTimeout(messagesTimer);
      if (notifTimer) clearTimeout(notifTimer);
      try { if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis); } catch (_) {}
      try { appStateSub?.remove?.(); } catch (_) {}
      try { if (channel) supabase.removeChannel(channel); } catch (_) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const loadChatMessages = async otherUserId => {
    if (!otherUserId || !user?.id) return;
    try {
      const { data, error } = await supabase.from('messages')
        .select('*')
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
        .or(`sender_id.eq.${otherUserId},receiver_id.eq.${otherUserId}`)
        .order('created_at', { ascending: true });
      if (error) throw error;
      setChatMessages(data || []);
    } catch (error) {
      console.log('Chat messages error:', error.message);
      Alert.alert('Unable to load messages', error.message || 'Please try again.');
    }
  };

  const openChatWithUser = async (targetUserId, targetProfile = null) => {
    if (!user?.id || !targetUserId || targetUserId === user.id) {
      Alert.alert('Unable to open chat', 'This user profile is not available.');
      return;
    }

    const otherUser = targetProfile || (
      viewedProfile?.id === targetUserId ? viewedProfile : null
    ) || { id: targetUserId, display_name: 'VAYPE User', username: 'user' };

    const partnerKey = String(targetUserId);
    // Mark this thread active before any poll/realtime race
    activeConversationIdRef.current = partnerKey;
    let knownLatestId = null;
    try {
      const known = (conversations || []).find(c => String(c.id) === partnerKey);
      knownLatestId = known?.latestMessage?.id || null;
    } catch (_) {}
    if (knownLatestId) saveChatLastRead(partnerKey, new Date().toISOString(), knownLatestId);

    setActiveConversation({ id: targetUserId, otherUser });
    setChatMessages([]);
    setMessageText('');
    setMessagesLoading(true);
    setScreen('Chat');
    await loadChatMessages(targetUserId);

    try {
      await supabase.from('messages')
        .update({ is_read: true })
        .eq('sender_id', targetUserId)
        .eq('receiver_id', user.id);
    } catch (_) {}
    try {
      await supabase.from('notifications')
        .update({ is_read: true })
        .eq('recipient_id', user.id)
        .eq('actor_id', targetUserId)
        .eq('type', 'message');
    } catch (_) {}

    setNotifications(list => {
      const next = (list || []).map(n =>
        (n.type === 'message' && String(n.actor_id) === partnerKey) ? { ...n, is_read: true } : n
      );
      notificationsSigRef.current = next.map(n => `${n.id}:${n.is_read ? 1 : 0}`).join('|');
      return next;
    });

    let latestId = knownLatestId;
    try {
      const { data: latestRows } = await supabase.from('messages')
        .select('id')
        .or(`and(sender_id.eq.${targetUserId},receiver_id.eq.${user.id}),and(sender_id.eq.${user.id},receiver_id.eq.${targetUserId})`)
        .order('created_at', { ascending: false })
        .limit(1);
      if (latestRows?.[0]?.id) latestId = latestRows[0].id;
    } catch (_) {}
    if (latestId) saveChatLastRead(partnerKey, new Date().toISOString(), latestId);

    await Promise.all([loadConversations(), loadNotifications({ silent: true })]);
    if (latestId) saveChatLastRead(partnerKey, new Date().toISOString(), latestId);
    setMessagesLoading(false);
  };

  const scrollChatToEnd = (animated = true) => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        chatScrollRef.current?.scrollToEnd({ animated });
      }, 50);
    });
  };

  const sendPrivateMessage = async () => {
    const content = messageText.trim();
    if (!content || !user?.id || !activeConversation?.id || sendingMessage) return;

    setSendingMessage(true);
    try {
      const { data, error } = await supabase.from('messages').insert({
        sender_id: user.id,
        receiver_id: activeConversation.id,
        content,
      }).select().single();

      if (error) throw error;
      setChatMessages(current => [...current, data]);
      setMessageText('');
      scrollChatToEnd(true);
      await createNotification({ recipientId: activeConversation.id, type: 'message', message: 'sent you a private message' });
      await loadConversations();
    } catch (error) {
      console.log('Send message error:', error.message);
      Alert.alert('Message not sent', error.message || 'Please try again.');
    } finally {
      setSendingMessage(false);
    }
  };

  useEffect(() => {
    if (screen === 'Messages' && user?.id) loadConversations();
  }, [screen, user?.id, loadConversations]);

  useEffect(() => {
    if (screen !== 'Chat' || !activeConversation?.id) return undefined;

    loadChatMessages(activeConversation.id);
    const refreshChat = setInterval(() => {
      loadChatMessages(activeConversation.id);
      loadConversations();
    }, 4000);

    return () => clearInterval(refreshChat);
  }, [screen, activeConversation?.id, user?.id]);

  // Keep chat pinned to the latest message (like X / iMessage).
  useEffect(() => {
    if (screen !== 'Chat' || chatMessages.length === 0) return;
    scrollChatToEnd(true);
  }, [chatMessages.length, screen]);

  const openNotification = async notification => {
    await markNotificationRead(notification.id);

    if (notification.type === 'follow') {
      openUserProfile(notification.actor_id);
      return;
    }
    if (notification.type === 'message') {
      const { data } = await supabase.from('profiles').select('id,username,display_name,avatar_url').eq('id', notification.actor_id).maybeSingle();
      await openChatWithUser(notification.actor_id, data || null);
      return;
    }

    if (notification.post_id) {
      try {
        const { data, error } = await supabase.from('posts')
          .select('*').eq('id', notification.post_id).maybeSingle();
        if (error) throw error;
        if (data) {
          await openDiscussion(data);
        } else {
          setScreen('Home');
        }
      } catch (error) {
        console.log('Open notification post:', error.message);
        setScreen('Home');
      }
    }
  };

  // Only re-run when the signed-in user changes — unstable load* deps used to
  // re-fire loadNotifications with a spinner and blink the list every few seconds.
  useEffect(() => {
    if (user?.id) {
      loadProfile();
      loadFeed();
      loadBookmarks();
      loadFollowing();
      loadMutesAndBlocks();
      loadNotifications({ silent: false });
      loadTrendingHashtags();
      loadProfileTimeline('Posts');
      loadProfileTimeline('Reposts');
    } else {
      notificationsSigRef.current = '';
      setFollowingIds([]);
      setMutedIds([]);
      setBlockedIds([]);
      setFollowLoading({});
      setNotifications([]);
      setUnreadNotifications(0);
      setProfileOwnPosts([]);
      setProfileOwnReposts([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      try { setBottomNavVisible(true); } catch (_) {}
      try { setHomeHeaderVisible(true); } catch (_) {}
      // Home: only pull posts newer than the top of the list (preserve scroll + already-loaded pages)
      const tasks = [
        loadFeed({ newerOnly: true }),
        loadBookmarks(),
        loadFollowing(),
        loadMutesAndBlocks(),
        loadTrendingHashtags(),
        loadNotifications({ silent: true }),
        loadConversations(),
      ];
      if (screen === 'PublicProfile' && viewedUserId) {
        tasks.push(openUserProfile(viewedUserId));
      }
      if (screen === 'Profile') {
        tasks.push(loadProfileTimeline('Posts'));
        tasks.push(loadProfileTimeline('Reposts'));
      }
      await Promise.all(tasks);
    } catch (e) {
      console.log('refresh', e?.message);
    } finally {
      setRefreshing(false);
      setPullDistance(0);
      homePullTriggered.current = false;
    }
  };

  const publishPost = async () => {
    const content = composer.trim();

    // Text, media, or quote card is enough to publish.
    if ((!content && !selectedMedia && !quotePost) || !user?.id || publishing) return;

    setPublishing(true);
    setMediaUploading(Boolean(selectedMedia));

    try {
      let mediaUrl = null;
      let mediaType = null;

      if (selectedMedia) {
        const response = await fetch(selectedMedia.uri);
        const blob = await response.blob();

        const fallbackExtension = selectedMedia.type === 'video' ? 'mp4' : 'jpg';
        const extension = (
          selectedMedia.fileName?.split('.').pop() || fallbackExtension
        ).toLowerCase().replace(/[^a-z0-9]/g, '') || fallbackExtension;

        const path = `${user.id}/posts/${Date.now()}.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from('post-media')
          .upload(path, blob, {
            contentType: selectedMedia.mimeType ||
              (selectedMedia.type === 'video' ? 'video/mp4' : 'image/jpeg'),
            upsert: false,
          });

        if (uploadError) throw uploadError;

        const { data: publicData } = supabase.storage
          .from('post-media')
          .getPublicUrl(path);

        mediaUrl = publicData.publicUrl;
        mediaType = selectedMedia.type;
      }

      const payload = {
        user_id: user.id,
        content: content || '',
        media_url: mediaUrl,
        media_type: mediaType,
      };
      if (quotePost?.id) {
        payload.repost_of_id = quotePost.id;
      }

      const { error } = await supabase.from('posts').insert(payload);

      if (error) throw error;

      if (quotePost?.user_id && quotePost.user_id !== user.id) {
        try {
          await createNotification({
            recipientId: quotePost.user_id,
            type: 'repost',
            postId: quotePost.id,
            message: content ? 'quoted your post' : 'reposted your post',
          });
        } catch (e) {
          console.log('Quote notify error:', e?.message);
        }
      }

      setComposer('');
      setSelectedMedia(null);
      setQuotePost(null);
      setHashtagSuggestions([]);
      setScreen('Home');
      await loadFeed();
      await loadProfileTimeline('Posts');
      await loadTrendingHashtags();
    } catch (error) {
      console.log('Publish error:', error);
      Alert.alert(
        'Unable to publish',
        error.message || 'Please try again.'
      );
    } finally {
      setPublishing(false);
      setMediaUploading(false);
    }
  };

  const toggleLike = async post => {
    if (!user?.id) return;

    // Community: like THIS feed card only (original and repost stay independent)
    if (isCommunityPost(post) || isCommunityPost(post.originalPost)) {
      const wasLiked = Boolean(post.liked);
      const tid = String(post.id);
      const touch = (list) => (list || []).map(p => {
        if (String(p.id) !== tid) return p;
        return {
          ...p,
          liked: !wasLiked,
          likeCount: Math.max(0, (p.likeCount || p.like_count || 0) + (wasLiked ? -1 : 1)),
          like_count: Math.max(0, (p.likeCount || p.like_count || 0) + (wasLiked ? -1 : 1)),
        };
      });
      setCommunityPosts(touch);
      setCommunityDetailPosts(touch);

      let liked = readCommunityEngagement('likes').map(String);
      liked = wasLiked ? liked.filter(id => id !== tid) : [tid, ...liked.filter(id => id !== tid)];
      writeCommunityEngagement('likes', liked);

      if (!tid.startsWith('local-')) {
        try {
          if (wasLiked) {
            await supabase.from('likes').delete().eq('user_id', user.id).eq('post_id', post.id);
          } else {
            await supabase.from('likes').insert({ user_id: user.id, post_id: post.id });
          }
        } catch (_) {}
      }
      return;
    }

    const target = post.originalPost || post;
    const wasLiked = Boolean(post.liked || target.liked);

    patchPostInLists(target.id, p => ({
      ...p,
      liked: !wasLiked,
      likeCount: Math.max(0, (p.likeCount || p.like_count || 0) + (wasLiked ? -1 : 1)),
      like_count: Math.max(0, (p.likeCount || p.like_count || 0) + (wasLiked ? -1 : 1)),
    }));

    const result = wasLiked
      ? await supabase.from('likes').delete()
          .eq('user_id', user.id).eq('post_id', target.id)
      : await supabase.from('likes').insert({
          user_id: user.id, post_id: target.id,
        });

    if (result.error) {
      console.log('Like error:', result.error.message);
      patchPostInLists(target.id, p => ({
        ...p,
        liked: wasLiked,
        likeCount: Math.max(0, (p.likeCount || 0) + (wasLiked ? 1 : -1)),
      }));
      await Promise.all([loadFeed({ append: false }), loadBookmarks()]);
    }
    // Like notifications: created by DB trigger only (avoid double count with client insert)
  };

  const toggleBookmark = async post => {
    if (!user?.id) return;

    // Community: bookmark THIS feed card only (original ≠ repost)
    if (isCommunityPost(post) || isCommunityPost(post.originalPost)) {
      const wasSaved = Boolean(post.bookmarked);
      const tid = String(post.id);
      const touch = (list) => (list || []).map(p => {
        if (String(p.id) !== tid) return p;
        return { ...p, bookmarked: !wasSaved };
      });
      setCommunityPosts(touch);
      setCommunityDetailPosts(touch);

      const saved = readCommunityEngagement('bookmarks');
      let next;
      if (wasSaved) {
        next = saved.filter(item => String(item.id || item) !== tid);
      } else {
        const entry = {
          id: post.id,
          user_id: post.user_id,
          community_id: post.community_id || post.originalPost?.community_id,
          content: post.content || post.originalPost?.content || '',
          media_url: post.media_url || post.originalPost?.media_url,
          created_at: post.created_at,
          community: post.community || post.originalPost?.community,
          author: post.author,
          originalPost: post.originalPost || null,
          repost_of_id: post.repost_of_id || null,
          bookmarked: true,
          liked: post.liked,
          likeCount: post.likeCount || post.like_count || 0,
          saved_at: new Date().toISOString(),
        };
        next = [entry, ...saved.filter(item => String(item.id || item) !== tid)];
      }
      writeCommunityEngagement('bookmarks', next);

      if (!tid.startsWith('local-')) {
        try {
          if (wasSaved) {
            await supabase.from('bookmarks').delete().eq('user_id', user.id).eq('post_id', post.id);
          } else {
            await supabase.from('bookmarks').insert({ user_id: user.id, post_id: post.id });
          }
        } catch (_) {}
      }
      return;
    }

    const target = post.originalPost || post;
    const wasSaved = Boolean(post.bookmarked || target.bookmarked);

    if (wasSaved) {
      const { error } = await supabase.from('bookmarks').delete()
        .eq('user_id', user.id).eq('post_id', target.id);
      if (error) {
        Alert.alert('Bookmark error', error.message);
        return;
      }

      patchPostInLists(target.id, p => ({ ...p, bookmarked: false }));
      setBookmarkedPosts(current => current.filter(p => p.id !== target.id && (p.repost_of_id || p.id) !== target.id));
    } else {
      const { error } = await supabase.from('bookmarks').insert({
        user_id: user.id, post_id: target.id,
      });
      if (error) {
        Alert.alert('Bookmark error', error.message);
        return;
      }

      patchPostInLists(target.id, p => ({ ...p, bookmarked: true }));
      await loadBookmarks();
    }
  };

  const repost = async post => {
    if (!user?.id) return;
    const target = post.originalPost || post;

    if (target.user_id === user.id) {
      Alert.alert('Repost', 'You cannot repost your own post.');
      return;
    }

    // Community reposts stay inside Communities only
    if (isCommunityPost(post) || isCommunityPost(target)) {
      const tid = String(target.id);
      const done = readCommunityEngagement('reposts').map(String);
      if (done.includes(tid)) {
        Alert.alert('Already reposted', 'You have already reposted this post.');
        return;
      }
      writeCommunityEngagement('reposts', [tid, ...done]);
      patchPostInLists(target.id, p => ({
        ...p,
        repostCount: Math.max(0, (p.repostCount || p.repost_count || 0) + 1),
        repost_count: Math.max(0, (p.repostCount || p.repost_count || 0) + 1),
      }));

      // Publish a community-scoped repost into shared community feed
      const repostPayload = {
        id: `local-crepost-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        user_id: user.id,
        community_id: target.community_id || post.community_id,
        content: '',
        repost_of_id: target.id,
        created_at: new Date().toISOString(),
        community: target.community || post.community,
        author: {
          display_name: profile?.display_name || 'VAYPE User',
          username: profile?.username || 'user',
          avatar_url: profile?.avatar_url || null,
        },
        originalPost: {
          ...target,
          author: target.author || post.author,
          community: target.community || post.community,
        },
        likeCount: 0,
        repostCount: 0,
        replyCount: 0,
      };
      try {
        const g = readGlobalCommunityPosts().filter(p => String(p.id) !== String(repostPayload.id));
        g.unshift(repostPayload);
        writeGlobalCommunityPosts(g);
        const local = readCommunityStore('posts').filter(p => String(p.id) !== String(repostPayload.id));
        local.unshift(repostPayload);
        writeCommunityStore('posts', local);
      } catch (_) {}
      setCommunityPosts(prev => [repostPayload, ...prev.filter(p => String(p.id) !== String(repostPayload.id))]);
      return;
    }

    const { data: existing, error: checkError } = await supabase.from('posts')
      .select('id').eq('user_id', user.id)
      .eq('repost_of_id', target.id).maybeSingle();

    if (checkError) {
      Alert.alert('Repost failed', checkError.message);
      return;
    }
    if (existing) {
      Alert.alert('Already reposted', 'You have already reposted this post.');
      return;
    }

    const { error } = await supabase.from('posts').insert({
      user_id: user.id, repost_of_id: target.id,
    });
    if (error) Alert.alert('Repost failed', error.message);
    else {
      await createNotification({ recipientId: target.user_id, type: 'repost', postId: target.id, message: 'reposted your post' });
      await loadFeed();
      await loadProfileTimeline('Reposts');
      // Reflect higher repost count on the original across lists
      patchPostInLists(target.id, p => ({
        ...p,
        repostCount: Math.max(0, (p.repostCount || 0) + 1),
      }));
    }
  };

  const removeOwnRepost = async post => {
    if (!user?.id || !post?.id || String(post.user_id) !== String(user.id) || !post.repost_of_id) return;
    closePostMenu();
    try {
      const { error } = await supabase.from('posts').delete()
        .eq('id', post.id).eq('user_id', user.id);
      if (error) throw error;
      setPosts(current => current.filter(item => item.id !== post.id));
      setBookmarkedPosts(current => current.filter(item => item.id !== post.id));
      setPublicPosts(current => current.filter(item => item.id !== post.id));
      setProfileOwnReposts(current => current.filter(item => item.id !== post.id));
      setExploreTopicPosts(current => current.filter(item => item.id !== post.id));
      if (post.repost_of_id) {
        patchPostInLists(post.repost_of_id, p => ({
          ...p,
          repostCount: Math.max(0, (p.repostCount || 0) - 1),
        }));
      }
      if (screen === 'Profile') await loadProfileTimeline('Reposts');
    } catch (error) {
      Alert.alert('Could not remove repost', error.message || 'Please try again.');
    }
  };

  const buildPostShareLink = post => {
    const target = post?.originalPost || post;
    if (!target?.id) return SHARE_ORIGIN;
    // Community posts get a dedicated path so previews can show community context
    if (target.community_id || target.community?.id || post?.community_id || post?.community?.id) {
      const cid = target.community_id || target.community?.id || post?.community_id || post?.community?.id;
      return `${SHARE_ORIGIN}/c/${cid}/post/${target.id}`;
    }
    return `${SHARE_ORIGIN}/post/${target.id}`;
  };

  const buildPostShareMessage = post => {
    const target = post?.originalPost || post;
    if (!target) return `Shared from VAYPE\n${SHARE_ORIGIN}`;
    const author = target.author || post.author || {};
    const name = author.display_name || author.username || 'VAYPE user';
    const handle = author.username ? `@${author.username}` : '';
    const content = (target.content || '').trim();
    const link = buildPostShareLink(post);
    const header = handle ? `${name} (${handle})` : name;
    const communityName = target.community?.name || post?.community?.name;
    const communityLine = communityName ? ` in ${communityName}` : '';
    const isRepost = Boolean(post?.repost_of_id && !(post.content || '').trim());
    const repostPrefix = isRepost ? 'Reposted · ' : '';
    const body = content ? `“${content}”` : (target.media_url ? '(photo / video)' : '(post)');
    return `${repostPrefix}${header}${communityLine}\n${body}\n\n${link}`;
  };

  const sharePost = async post => {
    try {
      const link = buildPostShareLink(post);
      await Share.share({
        message: buildPostShareMessage(post),
        title: 'Post from VAYPE',
        url: link,
      });
    } catch (error) {
      console.log('Share error:', error.message);
    }
  };

  // —— X-style post menu ——

  const recordImpression = async (postId) => {
    if (!user?.id || !postId) return;
    const key = `${user.id}:${postId}`;
    if (recordedImpressionsRef.current.has(key)) return;
    recordedImpressionsRef.current.add(key);
    try {
      // Secure server-side verification (qualification vs monetization decided on backend)
      const { data, error } = await supabase.rpc('record_verified_impression', {
        p_post_id: postId,
      });
      if (error) {
        console.log('Impression RPC error:', error.message);
        recordedImpressionsRef.current.delete(key);
      }
    } catch (e) {
      recordedImpressionsRef.current.delete(key);
      console.log('Impression exception:', e?.message);
    }
  };

  const recordLinkClick = async (postId, url) => {
    if (!user?.id || !postId || !url) return;
    try {
      const { error } = await supabase.from('post_link_clicks').insert({
        post_id: postId,
        user_id: user.id,
        url: String(url).slice(0, 2000),
      });
      if (error) console.log('Link click error:', error.message);
    } catch (e) {
      console.log('Link click exception:', e?.message);
    }
  };

  const renderPostText = (content, postId, textColor) => {
    const text = content || '';
    // Tokenize URLs and hashtags
    const re = /(https?:\/\/[^\s<>"']+)|(#[\w\u0600-\u06FF]+)/gi;
    const parts = [];
    let last = 0;
    let m;
    const src = text;
    while ((m = re.exec(src)) !== null) {
      if (m.index > last) parts.push({ type: 'text', value: src.slice(last, m.index) });
      if (m[1]) parts.push({ type: 'url', value: m[1] });
      else if (m[2]) parts.push({ type: 'hash', value: m[2] });
      last = m.index + m[0].length;
    }
    if (last < src.length) parts.push({ type: 'text', value: src.slice(last) });
    if (!parts.length) parts.push({ type: 'text', value: text });

    return (
      <Text style={[styles.postContent, { color: textColor }]}>
        {parts.map((part, i) => {
          if (part.type === 'url') {
            return (
              <Text
                key={`u-${i}`}
                style={{ color: X_BLUE }}
                onPress={async () => {
                  try {
                    if (typeof recordLinkClick === 'function') await recordLinkClick(postId, part.value);
                  } catch (e) {}
                  try {
                    await Linking.openURL(part.value);
                  } catch (e) {
                    try { await Share.share({ message: part.value }); } catch (e2) {}
                  }
                }}
              >
                {part.value}
              </Text>
            );
          }
          if (part.type === 'hash') {
            return (
              <Text
                key={`h-${i}`}
                style={{ color: X_BLUE }}
                onPress={() => {
                  setScreen('Explore');
                  setSearchText(part.value);
                  runExploreSearch(part.value.replace(/^#/, ''));
                  setSelectedExploreCategory(null);
                  setSelectedExploreTopic(part.value);
                }}
              >
                {part.value}
              </Text>
            );
          }
          return <Text key={`t-${i}`}>{part.value}</Text>;
        })}
      </Text>
    );
  };

  const openPostMenu = post => {
    setMenuPost(post);
    setMenuVisible(true);
    setReportVisible(false);
    setReplyPermVisible(false);
  };

  const closePostMenu = () => {
    setMenuVisible(false);
    setReportVisible(false);
    setReplyPermVisible(false);
    setMenuConfirm(null);
    setEngagementStats({
      likes: 0, replies: 0, reposts: 0,
      impressions: 0, linkClicks: 0, loading: false,
    });
    setMenuPost(null);
  };

  const isOwnPost = post => {
    // Ownership = who created the feed row (your repost/quote counts as yours)
    return Boolean(post && user?.id && String(post.user_id) === String(user.id));
  };

  const removePostFromUi = (postId) => {
    const match = (p) => String(p.id) !== String(postId) && String(p.repost_of_id || '') !== String(postId);
    setPosts(current => current.filter(match));
    setBookmarkedPosts(current => current.filter(match));
    setPublicPosts(current => current.filter(match));
    setProfileOwnPosts(current => current.filter(match));
    setProfileOwnReposts(current => current.filter(match));
    if (String(profile?.pinned_post_id) === String(postId)) {
      setProfile(current => current ? { ...current, pinned_post_id: null } : current);
    }
    if (String(selectedPost?.id) === String(postId)) {
      setSelectedPost(null);
      setScreen('Home');
    }
  };

  const deletePost = async post => {
    // Delete the feed row the current user owns (not the quoted original).
    const row = post;
    if (!user?.id || !row?.id) return;
    const ownsRow = String(row.user_id) === String(user.id);
    const original = post?.originalPost;
    const ownsOriginal = original && String(original.user_id) === String(user.id);
    if (!ownsRow && !ownsOriginal) return;

    const deleteId = ownsRow ? row.id : original.id;

    const runDelete = async () => {
      removePostFromUi(deleteId);
      try {
        await Promise.allSettled([
          supabase.from('likes').delete().eq('post_id', deleteId).eq('user_id', user.id),
          supabase.from('bookmarks').delete().eq('post_id', deleteId).eq('user_id', user.id),
        ]);

        if (String(profile?.pinned_post_id) === String(deleteId)) {
          await supabase.from('profiles')
            .update({ pinned_post_id: null })
            .eq('id', user.id);
        }

        const { data, error } = await supabase.from('posts')
          .delete()
          .eq('id', deleteId)
          .eq('user_id', user.id)
          .select('id');

        if (error) throw error;

        // Keep profile lists in sync
        setProfileOwnPosts(current => current.filter(p => String(p.id) !== String(deleteId)));
        setProfileOwnReposts(current => current.filter(p => String(p.id) !== String(deleteId)));

        if (!data || data.length === 0) {
          Alert.alert(
            'Delete needs DB policy',
            'Post hidden here. To delete in the database, run this in Supabase SQL:\n\n'
            + 'alter table posts enable row level security;\n'
            + 'drop policy if exists "Users can delete own posts" on posts;\n'
            + 'create policy "Users can delete own posts" on posts for delete to authenticated using (auth.uid() = user_id);'
          );
        }
      } catch (error) {
        Alert.alert(
          'Delete issue',
          (error.message || 'Permission error')
          + '\n\nPost was removed from your screen. Check posts DELETE RLS policy if it reappears after refresh.'
        );
      }
    };

    // Close sheet first so iOS Alert works
    closePostMenu();

    setTimeout(() => {
      if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.confirm === 'function') {
        if (window.confirm('Delete post? This can’t be undone and it will be removed from your profile and timeline.')) {
          runDelete();
        }
        return;
      }
      Alert.alert(
        'Delete post?',
        'This can’t be undone and it will be removed from your profile and timeline.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => { runDelete(); } },
        ]
      );
    }, 350);
  };

  const openEditPost = post => {
    const target = post.originalPost || post;
    if (!user?.id || String(target.user_id) !== String(user.id)) return;
    setEditText(target.content || '');
    setMenuPost(post);
    setMenuVisible(false);
    setEditVisible(true);
  };

  const saveEditPost = async () => {
    const target = menuPost?.originalPost || menuPost;
    if (!target || !user?.id || editSaving) return;
    const content = editText.trim();
    if (!content && !target.media_url) {
      Alert.alert('Empty post', 'Write something or keep the media.');
      return;
    }
    setEditSaving(true);
    try {
      const { data, error } = await supabase.from('posts')
        .update({ content })
        .eq('id', target.id)
        .eq('user_id', user.id)
        .select()
        .single();
      if (error) throw error;

      const patch = list => list.map(p => {
        if (p.id === target.id) return { ...p, content: data.content };
        if (p.repost_of_id === target.id && p.originalPost) {
          return { ...p, originalPost: { ...p.originalPost, content: data.content } };
        }
        return p;
      });
      setPosts(patch);
      setBookmarkedPosts(patch);
      setPublicPosts(patch);
      setSelectedPost(current => current?.id === target.id ? { ...current, content: data.content } : current);
      setEditVisible(false);
      setMenuPost(null);
    } catch (error) {
      Alert.alert('Could not save', error.message || 'Please try again.');
    } finally {
      setEditSaving(false);
    }
  };

  const pinPost = async post => {
    const target = post.originalPost || post;
    if (!user?.id || target.user_id !== user.id) return;
    const alreadyPinned = profile?.pinned_post_id === target.id;
    const nextPinned = alreadyPinned ? null : target.id;
    try {
      const { data, error } = await supabase.from('profiles')
        .update({ pinned_post_id: nextPinned })
        .eq('id', user.id)
        .select()
        .single();
      if (error) throw error;
      setProfile(data || { ...profile, pinned_post_id: nextPinned });
      closePostMenu();
      setScreen('Profile');
      setProfileTab('Posts');
      Alert.alert(alreadyPinned ? 'Unpinned' : 'Pinned', alreadyPinned
        ? 'Post removed from your profile pin.'
        : 'Post pinned to the top of your profile.');
    } catch (error) {
      // Local session pin if column missing — still show on profile this session
      setProfile(current => current ? { ...current, pinned_post_id: nextPinned } : current);
      closePostMenu();
      setScreen('Profile');
      setProfileTab('Posts');
      Alert.alert(
        alreadyPinned ? 'Unpinned' : 'Pinned (this device)',
        error.message?.includes('pinned_post_id')
          ? 'Pinned for this session. To save permanently, run in Supabase SQL:\n\nalter table profiles add column if not exists pinned_post_id uuid references posts(id);'
          : (alreadyPinned ? 'Post unpinned.' : 'Post pinned to the top of your profile.')
      );
    }
  };

  const setWhoCanReply = async (post, permission) => {
    const target = post.originalPost || post;
    if (!user?.id || target.user_id !== user.id) return;
    const labels = { everyone: 'Everyone', following: 'People you follow', none: 'Only you' };
    const patch = list => list.map(p =>
      p.id === target.id ? { ...p, reply_permission: permission } : p
    );
    try {
      const { error } = await supabase.from('posts')
        .update({ reply_permission: permission })
        .eq('id', target.id)
        .eq('user_id', user.id);
      if (error) throw error;
      setPosts(patch);
      setMenuPost(current => current ? { ...current, reply_permission: permission } : current);
      setSelectedPost(current => current?.id === target.id
        ? { ...current, reply_permission: permission }
        : current);
      setReplyPermVisible(false);
      closePostMenu();
      Alert.alert('Updated', `Who can reply: ${labels[permission] || permission}`);
    } catch (error) {
      // Keep selection in app state even if column not in DB yet
      setPosts(patch);
      setMenuPost(current => current ? { ...current, reply_permission: permission } : current);
      setSelectedPost(current => current?.id === target.id
        ? { ...current, reply_permission: permission }
        : current);
      setReplyPermVisible(false);
      closePostMenu();
      Alert.alert(
        'Saved on device',
        error.message?.includes('reply_permission')
          ? `Selection: ${labels[permission]}. To persist in the database, run:\n\nalter table posts add column if not exists reply_permission text default 'everyone';`
          : `Who can reply: ${labels[permission] || permission}`
      );
    }
  };

  const notInterestedInPost = post => {
    const target = post.originalPost || post;
    setHiddenPostIds(current => current.includes(target.id) ? current : [...current, target.id]);
    setPosts(current => current.filter(p => (p.repost_of_id || p.id) !== target.id));
    closePostMenu();
  };

  const applyMute = (authorId) => {
    setMutedIds(current => current.includes(authorId) ? current : [...current, authorId]);
    setPosts(current => current.filter(p => {
      if (p.user_id === authorId) return false;
      if (p.originalPost?.user_id === authorId) return false;
      return true;
    }));
  };

  const muteUser = async post => {
    const target = post.originalPost || post;
    const authorId = target.user_id;
    if (!user?.id || !authorId || String(authorId) === String(user.id)) {
      closePostMenu();
      return;
    }
    // Apply immediately (no Alert after Modal — reliable on iOS)
    try {
      const { error } = await supabase.from('mutes').insert({
        user_id: user.id,
        muted_user_id: authorId,
      });
      if (error && error.code !== '23505') console.log('Mute DB:', error.message);
    } catch (e) {
      console.log('Mute error:', e?.message);
    }
    setMutedIds(current => current.includes(authorId) ? current : [...current, authorId]);
    setPosts(current => current.filter(p =>
      p.user_id !== authorId && p.originalPost?.user_id !== authorId
    ));
    closePostMenu();
  };

  const unmuteUser = async (authorId) => {
    if (!user?.id || !authorId) return;
    try {
      const { error } = await supabase.from('mutes').delete()
        .eq('user_id', user.id)
        .eq('muted_user_id', authorId);
      if (error) console.log('Unmute DB:', error.message);
    } catch (e) {
      console.log('Unmute error:', e?.message);
    }
    setMutedIds(current => current.filter(id => id !== authorId));
    await loadFeed();
  };

  const blockUser = async post => {
    const target = post.originalPost || post;
    const authorId = target.user_id;
    if (!user?.id || !authorId || String(authorId) === String(user.id)) {
      closePostMenu();
      return;
    }
    try {
      await Promise.allSettled([
        supabase.from('follows').delete()
          .eq('follower_id', user.id).eq('following_id', authorId),
        supabase.from('follows').delete()
          .eq('follower_id', authorId).eq('following_id', user.id),
      ]);
      const { error } = await supabase.from('blocks').insert({
        blocker_id: user.id,
        blocked_id: authorId,
      });
      if (error && error.code !== '23505') console.log('Block DB:', error.message);
    } catch (e) {
      console.log('Block error:', e?.message);
    }
    setFollowingIds(current => current.filter(id => id !== authorId));
    setBlockedIds(current => current.includes(authorId) ? current : [...current, authorId]);
    setPosts(current => current.filter(p =>
      p.user_id !== authorId && p.originalPost?.user_id !== authorId
    ));
    closePostMenu();
  };

  const unblockUser = async targetUserId => {
    if (!user?.id || !targetUserId) return;
    try {
      await supabase.from('blocks').delete()
        .eq('blocker_id', user.id)
        .eq('blocked_id', targetUserId);
    } catch (error) {
      console.log('Unblock error:', error.message);
    }
    setBlockedIds(current => current.filter(id => id !== targetUserId));
    Alert.alert('Unblocked', 'You can see this account’s posts again after refresh.');
    await loadFeed();
  };

  const reportPost = async (post, reason) => {
    const target = post.originalPost || post;
    if (!user?.id || !target?.id) return;
    try {
      const { error } = await supabase.from('reports').insert({
        reporter_id: user.id,
        post_id: target.id,
        reason,
      });
      if (error) throw error;
    } catch (error) {
      console.log('Report error:', error.message);
      // Still hide for the reporter even if table missing
    }
    setHiddenPostIds(current => current.includes(target.id) ? current : [...current, target.id]);
    setPosts(current => current.filter(p => (p.repost_of_id || p.id) !== target.id));
    setReportVisible(false);
    closePostMenu();
    Alert.alert('Thanks for reporting', 'We’ll review this post. It has been hidden from your timeline.');
  };

  const copyPostLink = async post => {
    try {
      // X-style: name, quoted content, canonical link (rich preview on platforms that support url)
      const link = buildPostShareLink(post);
      await Share.share({
        message: buildPostShareMessage(post),
        title: 'Post from VAYPE',
        url: link,
      });
    } catch (error) {
      console.log('Copy link error:', error.message);
    }
    closePostMenu();
  };

  const viewEngagements = async post => {
    const target = post.originalPost || post;
    const postId = target?.id;
    if (!postId) return;

    const likes0 = Number(target.likeCount ?? post.likeCount ?? 0) || 0;
    const replies0 = Number(target.replyCount ?? post.replyCount ?? 0) || 0;
    const reposts0 = Number(target.repostCount ?? post.repostCount ?? 0) || 0;
    const impressions0 = Number(target.impression_count ?? 0) || 0;
    const linkClicks0 = Number(target.link_click_count ?? 0) || 0;

    setEngagementStats({
      likes: likes0, replies: replies0, reposts: reposts0,
      impressions: impressions0, linkClicks: linkClicks0, loading: true,
    });
    setMenuConfirm('engagements');

    try {
      const [likesRes, repliesRes, repostsRes, postRes, impRes, linkRes] = await Promise.all([
        supabase.from('likes').select('user_id').eq('post_id', postId),
        supabase.from('posts').select('id').eq('parent_post_id', postId),
        supabase.from('posts').select('id').eq('repost_of_id', postId),
        supabase.from('posts').select('impression_count, link_click_count').eq('id', postId).maybeSingle(),
        supabase.from('post_impressions').select('id', { count: 'exact', head: true }).eq('post_id', postId),
        supabase.from('post_link_clicks').select('id', { count: 'exact', head: true }).eq('post_id', postId),
      ]);
      const likes = (!likesRes.error && Array.isArray(likesRes.data)) ? likesRes.data.length : likes0;
      const replies = (!repliesRes.error && Array.isArray(repliesRes.data)) ? repliesRes.data.length : replies0;
      const reposts = (!repostsRes.error && Array.isArray(repostsRes.data)) ? repostsRes.data.length : reposts0;

      let impressions = postRes.data?.impression_count != null
        ? Number(postRes.data.impression_count) : impressions0;
      if ((!impressions || impressions === 0) && typeof impRes.count === 'number') {
        impressions = impRes.count;
      }

      let linkClicks = postRes.data?.link_click_count != null
        ? Number(postRes.data.link_click_count) : linkClicks0;
      if ((!linkClicks || linkClicks === 0) && typeof linkRes.count === 'number') {
        linkClicks = linkRes.count;
      }

      setEngagementStats({
        likes, replies, reposts, impressions, linkClicks, loading: false,
      });
    } catch (e) {
      console.log('Engagements error:', e?.message);
      setEngagementStats(s => ({ ...s, loading: false }));
    }
  };

  const openDiscussion = async post => {
    // Prefer the post that was passed (for "open original" we pass the original itself)
    const target = post?.id ? post : (post.originalPost || post);
    if (!target?.id) return;
    if (target?.id) recordImpression(target.id);

    // Remember where to return (stay in Communities when opened from there)
    setDiscussionReturnScreen(
      screen === 'Communities' || isCommunityPost(target) || isCommunityPost(post)
        ? 'Communities'
        : (screen === 'Discussion' ? discussionReturnScreen : screen)
    );

    setSelectedPost({
      ...target,
      // Use THIS card's engagement (independent for originals vs reposts)
      liked: Boolean(target.liked ?? post.liked),
      bookmarked: Boolean(target.bookmarked ?? post.bookmarked),
      likeCount: target.likeCount ?? target.like_count ?? post.likeCount ?? 0,
      replyCount: target.replyCount ?? target.comment_count ?? post.replyCount ?? 0,
      repostCount: target.repostCount ?? target.repost_count ?? post.repostCount ?? 0,
      author: target.author || post.author,
      community: target.community || post.community || null,
      community_id: target.community_id || post.community_id || null,
    });
    setReplies([]);
    setReplyText('');

    // Video posts open the X-style immersive player
    const isVideo = target.media_type === 'video' && target.media_url;
    setScreen(isVideo ? 'VideoPost' : 'Discussion');
    // Reflect deep link in the browser URL bar (so shares match what you see)
    try {
      const cid = target.community_id || target.community?.id || post?.community_id || post?.community?.id;
      if (cid) setWebPath(`/c/${cid}/post/${target.id}`);
      else setWebPath(`/post/${target.id}`);
    } catch (_) {}
    setLoadingReplies(true);

    try {
      const { data, error } = await supabase.from('posts').select('*')
        .eq('parent_post_id', target.id)
        .order('created_at', { ascending: true });
      if (error) throw error;

      const replyRows = data || [];
      const ids = [...new Set(replyRows.map(r => r.user_id))];
      let map = {};

      if (ids.length) {
        const { data: profiles } = await supabase.from('profiles')
          .select('id, username, display_name, avatar_url').in('id', ids);
        const __subMap2 = await fetchSubscriptionPlans((profiles || []).map(p => p.id));
      (profiles || []).forEach(p => { map[p.id] = { ...p, subscription_plan: __subMap2[p.id] || null }; });
      }

      setReplies(replyRows.map(reply => ({
        ...reply,
        author: map[reply.user_id] || {
          display_name: 'VAYPE User', username: 'user',
        },
      })));
    } catch (error) {
      console.log('Replies error:', error.message);
      Alert.alert('Unable to load replies', error.message);
    } finally {
      setLoadingReplies(false);
    }
  };

  // —— Deep links / shared URLs (https://vaypee.com/post/..., /@user, /daily/..., …) ——
  const openPostById = useCallback(async (postId, opts = {}) => {
    if (!postId) return false;
    try {
      const { data, error } = await supabase.from('posts').select('*').eq('id', postId).maybeSingle();
      if (error) throw error;
      if (!data) {
        Alert.alert('Post not found', 'This post may have been deleted or is private.');
        return false;
      }
      let author = { display_name: 'VAYPE User', username: 'user' };
      try {
        const { data: p } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url').eq('id', data.user_id).maybeSingle();
        if (p) author = p;
      } catch (_) {}
      let community = null;
      const cid = data.community_id || opts.communityId || null;
      if (cid) {
        try {
          const { data: c } = await supabase.from('communities')
            .select('id,name,username,logo_url').eq('id', cid).maybeSingle();
          community = c || { id: cid };
        } catch (_) {
          community = { id: cid };
        }
      }
      const enriched = {
        ...data,
        author,
        community,
        community_id: cid || data.community_id || null,
      };
      await openDiscussion(enriched);
      setWebPath(cid ? `/c/${cid}/post/${data.id}` : `/post/${data.id}`);
      return true;
    } catch (e) {
      console.log('openPostById', e?.message);
      Alert.alert('Unable to open post', e?.message || 'Please try again.');
      return false;
    }
  }, [user?.id]);

  const openArticleById = useCallback(async (articleId) => {
    if (!articleId) return false;
    try {
      let row = null;
      try {
        const { data, error } = await supabase.from('articles').select('*').eq('id', articleId).maybeSingle();
        if (!error && data) row = data;
      } catch (_) {}
      if (!row && typeof localStorage !== 'undefined' && user?.id) {
        try {
          const raw = localStorage.getItem(`vaype_local_articles_${user.id}`);
          const list = raw ? JSON.parse(raw) : [];
          row = (Array.isArray(list) ? list : []).find(a => String(a.id) === String(articleId)) || null;
        } catch (_) {}
      }
      if (!row) {
        Alert.alert('Article not found', 'This Long Read may have been removed.');
        return false;
      }
      let author = row.author || { display_name: 'VAYPE User', username: 'user' };
      if (row.user_id && !row.author) {
        try {
          const { data: p } = await supabase.from('profiles')
            .select('id,username,display_name,avatar_url').eq('id', row.user_id).maybeSingle();
          if (p) author = p;
        } catch (_) {}
      }
      setSelectedArticle({ ...row, author });
      setScreen('ArticleReader');
      setWebPath(`/article/${row.id}`);
      return true;
    } catch (e) {
      console.log('openArticleById', e?.message);
      Alert.alert('Unable to open article', e?.message || 'Please try again.');
      return false;
    }
  }, [user?.id]);

  const openDailyById = useCallback(async (vaypeId) => {
    if (!vaypeId) return false;
    try {
      const { data, error } = await supabase.from('daily_vyros').select('*').eq('id', vaypeId).maybeSingle();
      if (error) throw error;
      if (!data) {
        Alert.alert('Not found', 'This Daily VAYPE is no longer available.');
        return false;
      }
      let author = { display_name: 'VAYPE User', username: 'user' };
      try {
        const { data: p } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url').eq('id', data.user_id).maybeSingle();
        if (p) author = p;
      } catch (_) {}
      const item = { ...data, author };
      setSelectedDailyCategory(data.category || 'General');
      setDailyVaypeFeed([item]);
      setDailyVaypeIndex(0);
      setDailyVaypeMode('feed');
      setScreen('DailyVaype');
      setWebPath(`/daily/${data.id}`);
      return true;
    } catch (e) {
      console.log('openDailyById', e?.message);
      Alert.alert('Unable to open Daily VAYPE', e?.message || 'Please try again.');
      return false;
    }
  }, [user?.id]);

  const openProfileByUsername = useCallback(async (username) => {
    const handle = String(username || '').replace(/^@+/, '').toLowerCase();
    if (!handle) return false;
    try {
      const { data, error } = await supabase.from('profiles')
        .select('id,username').eq('username', handle).maybeSingle();
      if (error) throw error;
      if (!data?.id) {
        Alert.alert('Profile not found', `@${handle} does not exist on VAYPE.`);
        return false;
      }
      setWebPath(`/@${handle}`);
      await openUserProfile(data.id);
      return true;
    } catch (e) {
      console.log('openProfileByUsername', e?.message);
      Alert.alert('Unable to open profile', e?.message || 'Please try again.');
      return false;
    }
  }, [user?.id]);

  const handleDeepLink = useCallback(async (urlOrPath) => {
    const parsed = parseSharePath(urlOrPath);
    if (!parsed) return false;
    switch (parsed.type) {
      case 'home':
        setScreen('Home');
        setHomeHeaderVisible(true);
        setBottomNavVisible(true);
        lastHomeScrollY.current = 0;
        return true;
      case 'explore': {
        setScreen('Explore');
        setExploreMainTab('Trending');
        loadExploreData();
        const cat = selectedExploreCategory || 'Trending';
        const list = dynamicCategoryTopics[cat]?.length
          ? dynamicCategoryTopics[cat]
          : (EXPLORE_TOPIC_SEEDS[cat] || ['Today']);
        const topic = selectedExploreTopic || list[0];
        setSelectedExploreTopic(topic);
        loadExploreTopicPosts(cat, topic);
        return true;
      }
      case 'notifications':
        setScreen('Notifications');
        loadNotifications();
        return true;
      case 'messages':
        setScreen('Messages');
        loadConversations();
        return true;
      case 'my_profile':
        setScreen('Profile');
        setProfileStickyVisible(false);
        lastProfileScrollY.current = 0;
        loadBookmarks();
        loadFollowing();
        loadMutesAndBlocks();
        loadMyTodayVaype();
        loadProfileTimeline('Posts');
        loadProfileTimeline('Reposts');
        return true;
      case 'post':
        return openPostById(parsed.id);
      case 'community_post':
        return openPostById(parsed.id, { communityId: parsed.communityId });
      case 'article':
        return openArticleById(parsed.id);
      case 'daily':
        return openDailyById(parsed.id);
      case 'daily_feed':
        setScreen('DailyVaype');
        setDailyVaypeMode('feed');
        try { loadDailyVaypeFeed('General'); } catch (_) {}
        setWebPath('/daily');
        return true;
      case 'profile':
        return openProfileByUsername(parsed.username);
      case 'fund':
        setScreen('VaypeFund');
        setWebPath(`/fund/${parsed.id}`);
        return true;
      case 'fund_home':
        setScreen('VaypeFund');
        setWebPath('/fund');
        return true;
      case 'long_reads':
        try { openLongReads(); } catch (_) { setScreen('LongReads'); }
        setWebPath('/long-reads');
        return true;
      case 'communities':
        setScreen('Communities');
        setWebPath('/communities');
        return true;
      case 'community':
        setScreen('Communities');
        setWebPath(`/c/${parsed.id}`);
        try {
          const { data } = await supabase.from('communities').select('*').eq('id', parsed.id).maybeSingle();
          if (data) {
            setSelectedCommunity(data);
            setCommunityView('detail');
          }
        } catch (_) {}
        return true;
      default:
        return false;
    }
  }, [openPostById, openArticleById, openDailyById, openProfileByUsername]);

  // Cold start + live links: open shared vaypee.com paths
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (!session || authLoading) return undefined;
    let cancelled = false;

    const consume = async (source) => {
      if (!source) return;
      try {
        await handleDeepLink(source);
      } catch (e) {
        console.log('deep link', e?.message);
      }
    };

    if (!deepLinkHandledRef.current) {
      deepLinkHandledRef.current = true;
      (async () => {
        if (cancelled) return;
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          const path = window.location?.pathname || '/';
          await consume(path);
        } else {
          try {
            const initial = await Linking.getInitialURL();
            if (initial) await consume(initial);
          } catch (_) {}
        }
      })();
    }

    const sub = Linking.addEventListener?.('url', ({ url }) => { consume(url); });
    let onPop;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      onPop = () => {
        const path = window.location?.pathname || '/';
        consume(path);
      };
      window.addEventListener('popstate', onPop);
    }
    return () => {
      cancelled = true;
      try { sub?.remove?.(); } catch (_) {}
      if (onPop) window.removeEventListener('popstate', onPop);
    };
  }, [session, authLoading, handleDeepLink]);

  const sendReply = async () => {
    const content = replyText.trim();
    if (!content || !user?.id || !selectedPost || sendingReply) return;
    setSendingReply(true);

    try {
      const { data, error } = await supabase.from('posts').insert({
        user_id: user.id, content, parent_post_id: selectedPost.id,
      }).select().single();
      if (error) throw error;

      setReplies(current => [...current, {
        ...data,
        author: {
          display_name: profile?.display_name || 'VAYPE User',
          username: profile?.username || 'user',
          avatar_url: profile?.avatar_url || null,
        },
      }]);
      setReplyText('');
      await createNotification({ recipientId: selectedPost.user_id, type: 'comment', postId: selectedPost.id, message: 'commented on your post' });
      await Promise.all([loadFeed(), loadBookmarks()]);
    } catch (error) {
      Alert.alert('Unable to reply', error.message);
    } finally {
      setSendingReply(false);
    }
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
    setPosts([]);
    setBookmarkedPosts([]);
    setFollowingIds([]);
    setFollowLoading({});
    setNotifications([]);
    setUnreadNotifications(0);
    setConversations([]);
    setActiveConversation(null);
    setChatMessages([]);
    setMessageText('');
    setSelectedMedia(null);
    setScreen('Home');
  };

  const openProfile = () => setScreen('Profile');

  const openSideDrawer = useCallback(() => {
    sideDrawerOpenRef.current = true;
    setSideDrawerOpen(true);
    // Always start fully closed, then animate open — prevents "stuck in middle"
    sideDrawerAnim.stopAnimation();
    sideDrawerAnim.setValue(0);
    // Reset menu scroll to the top every time the drawer opens
    requestAnimationFrame(() => {
      try {
        drawerScrollRef.current?.scrollTo?.({ y: 0, animated: false });
      } catch (_) {}
    });
    Animated.spring(sideDrawerAnim, {
      toValue: 1,
      useNativeDriver: true,
      tension: 68,
      friction: 12,
    }).start();
  }, [sideDrawerAnim]);

  const closeSideDrawer = useCallback(() => {
    sideDrawerAnim.stopAnimation();
    Animated.timing(sideDrawerAnim, {
      toValue: 0,
      duration: 220,
      useNativeDriver: true,
    }).start(({ finished }) => {
      sideDrawerOpenRef.current = false;
      setSideDrawerOpen(false);
      // Hard-reset so the next open always starts from off-screen left
      sideDrawerAnim.setValue(0);
      try {
        drawerScrollRef.current?.scrollTo?.({ y: 0, animated: false });
      } catch (_) {}
    });
  }, [sideDrawerAnim]);

  const canEdgeSwipeDrawer = useCallback(() => {
    const s = screenRef.current;
    // Allow edge swipe on main tabs (web + native)
    return s === 'Home' || s === 'Explore' || s === 'DailyVaype'
      || s === 'Notifications' || s === 'Messages' || s === 'Profile';
  }, []);

  // Refs so PanResponder always sees current open/close helpers (avoids stale closures on web)
  const openSideDrawerRef = useRef(openSideDrawer);
  const closeSideDrawerRef = useRef(closeSideDrawer);
  useEffect(() => { openSideDrawerRef.current = openSideDrawer; }, [openSideDrawer]);
  useEffect(() => { closeSideDrawerRef.current = closeSideDrawer; }, [closeSideDrawer]);

  const EDGE_OPEN_ZONE = Platform.OS === 'web' ? 48 : 28;
  const LONG_PRESS_MS = 200;
  const drawerTouchStartRef = useRef({ x: 0, y: 0, t: 0 });
  const longPressArmedRef = useRef(false);
  const longPressTimerRef = useRef(null);

  const clearDrawerLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressArmedRef.current = false;
  }, []);

  const armDrawerLongPress = useCallback(() => {
    clearDrawerLongPress();
    longPressTimerRef.current = setTimeout(() => {
      longPressArmedRef.current = true;
      longPressTimerRef.current = null;
    }, LONG_PRESS_MS);
  }, [clearDrawerLongPress]);

  const isDrawerOpenGesture = (g) => {
    // Open: left → right (finger moves right). Close: right → left.
    const horizontal = Math.abs(g.dx) > Math.abs(g.dy) * 1.1 && Math.abs(g.dx) > 8;
    return horizontal;
  };

  const edgeDrawerPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: (e) => {
        if (!canEdgeSwipeDrawer()) return false;
        if (sideDrawerOpenRef.current) return false;
        const { pageX, pageY } = e.nativeEvent;
        drawerTouchStartRef.current = { x: pageX, y: pageY, t: Date.now() };
        // Edge: claim immediately. Anywhere else: start long-press timer only.
        if (pageX <= EDGE_OPEN_ZONE) {
          clearDrawerLongPress();
          return true;
        }
        armDrawerLongPress();
        return false;
      },
      onStartShouldSetPanResponderCapture: (e) => {
        if (!canEdgeSwipeDrawer() || sideDrawerOpenRef.current) return false;
        const { pageX, pageY } = e.nativeEvent;
        drawerTouchStartRef.current = { x: pageX, y: pageY, t: Date.now() };
        if (pageX <= EDGE_OPEN_ZONE) {
          clearDrawerLongPress();
          return true;
        }
        armDrawerLongPress();
        return false;
      },
      onMoveShouldSetPanResponder: (e, g) => {
        if (!canEdgeSwipeDrawer()) return false;
        if (!isDrawerOpenGesture(g)) {
          // Cancel long-press if user is clearly scrolling vertically
          if (Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx)) {
            clearDrawerLongPress();
          }
          return false;
        }
        if (sideDrawerOpenRef.current) {
          return g.dx < -8;
        }
        // Edge swipe (no long press needed)
        if (drawerTouchStartRef.current.x <= EDGE_OPEN_ZONE + 24 && g.dx > 8) {
          return true;
        }
        // Long-press anywhere, then swipe left→right to open
        const heldLongEnough = longPressArmedRef.current
          || (Date.now() - drawerTouchStartRef.current.t >= LONG_PRESS_MS);
        if (heldLongEnough && g.dx > 12) {
          longPressArmedRef.current = true;
          return true;
        }
        return false;
      },
      onMoveShouldSetPanResponderCapture: (e, g) => {
        if (!canEdgeSwipeDrawer()) return false;
        if (!isDrawerOpenGesture(g)) return false;
        if (sideDrawerOpenRef.current) return g.dx < -8;
        if (drawerTouchStartRef.current.x <= EDGE_OPEN_ZONE + 24 && g.dx > 8) return true;
        const heldLongEnough = longPressArmedRef.current
          || (Date.now() - drawerTouchStartRef.current.t >= LONG_PRESS_MS);
        return heldLongEnough && g.dx > 12;
      },
      onPanResponderGrant: () => {
        // Gesture claimed — keep long-press armed for the rest of this drag
        if (longPressTimerRef.current) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      },
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        if (sideDrawerOpenRef.current) {
          const progress = Math.max(0, Math.min(1, 1 + g.dx / SIDE_DRAWER_W));
          sideDrawerAnim.setValue(progress);
        } else if (g.dx > 0) {
          // Reveal drawer while dragging (works for edge + long-press swipe)
          sideDrawerOpenRef.current = true;
          setSideDrawerOpen(true);
          sideDrawerAnim.setValue(Math.min(1, g.dx / SIDE_DRAWER_W));
        }
      },
      onPanResponderRelease: (_, g) => {
        clearDrawerLongPress();
        // Prefer velocity + distance; fall back to current anim progress
        let progress = 0;
        try {
          // RN Animated internal value (works on native + web)
          progress = sideDrawerAnim._value ?? 0;
        } catch (_) {
          progress = 0;
        }
        if (sideDrawerOpenRef.current) {
          // Closing gesture or incomplete open
          if (g.dx < -50 || g.vx < -0.3 || progress < 0.4) {
            closeSideDrawerRef.current();
          } else {
            openSideDrawerRef.current();
          }
        } else if (g.dx > 55 || g.vx > 0.35 || progress >= 0.4) {
          openSideDrawerRef.current();
        } else {
          closeSideDrawerRef.current();
        }
      },
      onPanResponderTerminate: () => {
        clearDrawerLongPress();
        try {
          const progress = sideDrawerAnim._value ?? 0;
          if (progress >= 0.4) openSideDrawerRef.current();
          else closeSideDrawerRef.current();
        } catch (_) {
          if (sideDrawerOpenRef.current) openSideDrawerRef.current();
          else closeSideDrawerRef.current();
        }
      },
    })
  ).current;

  const onSideMenuPress = (id) => {
    closeSideDrawer();
    setTimeout(() => {
      if (id === 'my_vaype') {
        setProfileTab('VAYPE');
        setScreen('Profile');
        if (user?.id) {
          loadMyTodayVaype();
          loadUserDailyHistory(user.id);
        }
        return;
      }
      if (id === 'settings') {
        openSettings();
        return;
      }
      if (id === 'profile') {
        setProfileTab('Posts');
        setScreen('Profile');
        return;
      }
      if (id === 'bookmarks') {
        setProfileTab('Bookmarks');
        setScreen('Profile');
        loadBookmarks?.();
        return;
      }
      if (id === 'subscriptions') {
        setSelectedPlan('plus');
        setSubBilling('year');
        setScreen('Subscriptions');
        return;
      }
      if (id === 'long_reads') {
        openLongReads();
        return;
      }
      if (id === 'vaype_fund') {
        openVaypeFund();
        return;
      }
      if (id === 'vaype_awards') {
        openVaypeAwards();
        return;
      }
      if (id === 'communities') {
        openCommunities();
        return;
      }
      if (id === 'creator_hub') {
        setScreen('CreatorHub');
        loadCreatorEligibility?.();
        return;
      }
      if (id === 'earnings') {
        setScreen('Earnings');
        loadCreatorEligibility?.();
        loadWalletData?.();
        return;
      }
      if (id === 'wallet') {
        setScreen('Wallet');
        loadWalletData?.();
        return;
      }
      // Remaining placeholders
      const labels = {
        your_space: 'Your Space',
        vaype_spaces: 'VAYPE Spaces',
        help: 'Help center',
      };
      Alert.alert(labels[id] || 'Coming soon', 'This section is coming soon on VAYPE.');
    }, 240);
  };

  const renderFollowButton = targetUserId => {
    if (!targetUserId || targetUserId === user?.id) return null;
    const isFollowing = followingIds.includes(targetUserId);
    const isBusy = Boolean(followLoading[targetUserId]);
    // Community shell is always white — force readable colors
    const onWhite = screen === 'Communities';
    const followBorder = isFollowing
      ? (onWhite ? 'rgba(0,0,0,0.25)' : C.border)
      : (onWhite ? X_BLUE : C.accent);
    const followBg = isFollowing ? 'transparent' : (onWhite ? X_BLUE : C.accent);
    const followText = isFollowing
      ? (onWhite ? '#0F1419' : C.text)
      : '#FFFFFF';

    return (
      <TouchableOpacity
        onPress={() => toggleFollow(targetUserId)}
        disabled={isBusy}
        activeOpacity={0.75}
        style={[
          styles.followButton,
          {
            borderColor: followBorder,
            backgroundColor: followBg,
            opacity: isBusy ? 0.6 : 1,
          },
        ]}
      >
        {isBusy ? (
          <ActivityIndicator size="small" color={followText} />
        ) : (
          <Text style={[
            styles.followButtonText,
            { color: followText },
          ]}>
            {isFollowing ? 'Following' : 'Follow'}
          </Text>
        )}
      </TouchableOpacity>
    );
  }; 

  const renderPost = post => {
    const original = post.originalPost;
    // Quote = has quoted post + your own text; pure repost = quoted post + empty text
    const hasQuoteText = Boolean((post.content || '').trim());
    const isQuote = Boolean(post.repost_of_id) && hasQuoteText;
    const isRepost = Boolean(post.repost_of_id) && !hasQuoteText;
    const displayedOriginal = original || null;
    const author = post.author || {};
    const originalAuthor = (displayedOriginal && displayedOriginal.author) || {};
    const displayName = author.display_name || 'VAYPE User';
    const username = author.username || 'user';
    const originalName = originalAuthor.display_name || 'VAYPE User';
    const originalUsername = originalAuthor.username || 'user';
    const latestComment = post.latestComment;
    // Community pages are always white — force black typography even in dark mode
    const onCommunityShell = screen === 'Communities' || Boolean(post.community_id || post.community?.name);
    const T = onCommunityShell ? '#0F1419' : C.text;
    const M = onCommunityShell ? '#536471' : C.muted;
    const B = onCommunityShell ? 'rgba(0,0,0,0.10)' : C.border;

    const renderEmbeddedOriginal = () => {
      if (!displayedOriginal) {
        return (
          <Text style={[styles.postContent, { color: M }]}>
            Original post is no longer available.
          </Text>
        );
      }
      const openOriginal = () => {
        // Resolve freshest original from community stores if needed
        let original = displayedOriginal;
        if (post.repost_of_id || displayedOriginal.id) {
          const oid = String(post.repost_of_id || displayedOriginal.id);
          const fromFeed = (communityPosts || []).find(p => String(p.id) === oid && !p.repost_of_id);
          const fromGlobal = readGlobalCommunityPosts().find(p => String(p.id) === oid && !p.repost_of_id);
          const fromLocal = readCommunityStore('posts').find(p => String(p.id) === oid && !p.repost_of_id);
          original = fromFeed || fromGlobal || fromLocal || displayedOriginal;
        }
        // Open original inside its community (not the global Discussion screen)
        if (screen === 'Communities' || original.community_id || original.community || post.community_id || post.community) {
          openCommunityOriginalPost(original, post);
          return;
        }
        openDiscussion({
          ...original,
          community: original.community || post.community,
          community_id: original.community_id || post.community_id,
        });
      };
      return (
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={openOriginal}
          style={[styles.originalPost, { borderColor: B, backgroundColor: onCommunityShell ? '#FFFFFF' : undefined }]}
        >
          <View style={styles.originalHeader}>
            <TouchableOpacity
              onPress={(e) => {
                e?.stopPropagation?.();
                openUserProfile(displayedOriginal.user_id);
              }}
            >
              <Avatar name={originalName} size={30} C={{ ...C, border: B }} uri={originalAuthor.avatar_url} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.originalIdentity}
              onPress={(e) => {
                e?.stopPropagation?.();
                openUserProfile(displayedOriginal.user_id);
              }}
            >
              <Text numberOfLines={1} style={[styles.displayName, { color: T }]}>
                {originalName}
              </Text>
              <VerifiedBadge plan={originalAuthor.subscription_plan || displayedOriginal?.author?.subscription_plan} size={14} />
              <Text numberOfLines={1} style={[styles.handle, { color: M }]}>
                @{originalUsername}
              </Text>
              <Text style={[styles.timestamp, { color: M }]}>
                · {timeAgo(displayedOriginal.created_at)}
              </Text>
            </TouchableOpacity>
          </View>
          {displayedOriginal.content
            ? renderPostText(displayedOriginal.content, displayedOriginal.id, T)
            : null}
          {renderPostMedia(displayedOriginal)}
        </TouchableOpacity>
      );
    };

    return (
      <View key={post.id} style={[styles.post, { borderBottomColor: B }]}>
        <TouchableOpacity onPress={() => openUserProfile(post.user_id)}>
          <Avatar name={displayName} size={44} C={{ ...C, border: B }} uri={author.avatar_url} />
        </TouchableOpacity>

        <View style={styles.postBody}>
          {isRepost && (
            <View style={styles.repostHeaderRow}>
              <Text style={[styles.repostLabel, { color: M }]}>
                <Icon name="repeat-outline" size={13} color={M} C={C} />
                {'  '}{displayName} reposted
              </Text>
              {renderFollowButton(post.user_id)}
              <TouchableOpacity
                style={styles.moreButton}
                onPress={() => openPostMenu(post)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Icon name="ellipsis-horizontal" size={19} color={M} C={C} />
              </TouchableOpacity>
            </View>
          )}

          {/* Own header for normal posts and quotes */}
          {!isRepost && (
            <View style={styles.postHeader}>
              <TouchableOpacity
                onPress={() => openUserProfile(post.user_id)}
                style={styles.postIdentity}
              >
                <Text numberOfLines={1} style={[styles.displayName, { color: T }]}>
                  {displayName}
                </Text>
                <VerifiedBadge plan={author.subscription_plan} size={15} />
                <Text numberOfLines={1} style={[styles.handle, { color: M }]}>
                  @{username}
                </Text>
                <Text style={[styles.dot, { color: M }]}>·</Text>
                <Text style={[styles.timestamp, { color: M }]}>
                  {timeAgo(post.created_at)}
                </Text>
              </TouchableOpacity>
              {renderFollowButton(post.user_id)}
              <TouchableOpacity
                style={styles.moreButton}
                onPress={() => openPostMenu(post)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Icon name="ellipsis-horizontal" size={19} color={M} C={C} />
              </TouchableOpacity>
            </View>
          )}

          {/* Unified community badge — same people icon for every community, gray like X */}
          {!isRepost && post.community?.name ? (
            <View style={{
              flexDirection: 'row', alignItems: 'center', gap: 5,
              marginTop: -4, marginBottom: 6,
            }}>
              <Icon
                name="people"
                size={14}
                color={onCommunityShell ? '#536471' : C.muted}
                C={C}
              />
              <Text
                style={{
                  color: onCommunityShell ? '#536471' : C.muted,
                  fontSize: 13,
                  fontWeight: '600',
                }}
                numberOfLines={1}
              >
                {post.community.name}
              </Text>
            </View>
          ) : null}

          {isRepost ? (
            // Pure repost: only the original card
            renderEmbeddedOriginal()
          ) : isQuote ? (
            // Quote post: your text + embedded original (new post style)
            <>
              {renderPostText(post.content, post.id, T)}
              {renderEmbeddedOriginal()}
            </>
          ) : (
            <>
              {post.content ? renderPostText(post.content, post.id, T) : null}
              {renderPostMedia(post)}
            </>
          )}

          <View style={styles.actions}>
            <TouchableOpacity style={styles.action} onPress={() => openDiscussion(post)}>
              <Icon name="chatbubble-outline" size={19} color={M} C={C} />
              <Text style={[styles.actionText, { color: M }]}>
                {countLabel(post.replyCount)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.action} onPress={() => repost(post)}>
              <Icon name="repeat-outline" size={20} color={M} C={C} />
              <Text style={[styles.actionText, { color: M }]}>
                {countLabel(post.repostCount)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.action} onPress={() => toggleLike(post)}>
              <Icon
                name={post.liked ? 'heart' : 'heart-outline'}
                size={20}
                color={post.liked ? '#F05B85' : M}
                C={C}
              />
              <Text style={[styles.actionText, { color: post.liked ? '#F05B85' : M }]}>
                {countLabel(post.likeCount)}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.action} onPress={() => toggleBookmark(post)}>
              <Icon
                name={post.bookmarked ? 'bookmark' : 'bookmark-outline'}
                size={19}
                color={post.bookmarked ? X_BLUE : M}
                C={C}
              />
            </TouchableOpacity>

            <TouchableOpacity style={styles.action} onPress={() => sharePost(post)}>
              <Icon name="share-outline" size={19} color={M} C={C} />
            </TouchableOpacity>
          </View>

          {latestComment && (
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => openDiscussion(post)}
              style={[styles.latestComment, { borderTopColor: B }]}
            >
              <Avatar
                name={latestComment.author?.display_name}
                size={27}
                C={C}
                uri={latestComment.author?.avatar_url}
              />
              <View style={styles.latestCommentBody}>
                <Text style={[styles.latestCommentName, { color: T }]} numberOfLines={1}>
                  {latestComment.author?.display_name || 'VAYPE User'}
                  <VerifiedBadge plan={latestComment.author?.subscription_plan} size={13} />
                  <Text style={{ color: M, fontWeight: '400' }}>
                    {'  ·  '}{timeAgo(latestComment.created_at)}
                  </Text>
                </Text>
                <Text style={[styles.latestCommentText, { color: M }]} numberOfLines={2}>
                  {latestComment.content}
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {post.replyCount > 0 && (
            <TouchableOpacity
              onPress={() => openDiscussion(post)}
              style={styles.fullDiscussionButton}
            >
              <Text style={[styles.fullDiscussionText, { color: onCommunityShell ? X_BLUE : C.accent }]}>
                View full discussion
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderDiscussion = () => {
    const fromCommunities = discussionReturnScreen === 'Communities'
      || Boolean(selectedPost?.community_id || selectedPost?.community?.name);
    const shellWhite = fromCommunities;
    return (
    <View style={shellWhite ? { backgroundColor: '#FFFFFF', minHeight: '100%' } : undefined}>
      <TouchableOpacity
        style={[styles.backButton, { borderBottomColor: shellWhite ? 'rgba(0,0,0,0.08)' : C.border }]}
        onPress={() => setScreen(discussionReturnScreen || (fromCommunities ? 'Communities' : 'Home'))}
      >
        <Icon name="arrow-back" size={21} color={shellWhite ? '#0F1419' : C.text} C={C} />
        <Text style={[styles.backText, { color: shellWhite ? '#0F1419' : C.text }]}>Post</Text>
      </TouchableOpacity>

      {selectedPost && renderPost(selectedPost)}

      <View style={[styles.replyComposer, { borderBottomColor: C.border }]}>
        <Avatar name={profile?.display_name || 'VAYPE User'} C={C} uri={profile?.avatar_url} />
        <View style={styles.replyInputArea}>
          <TextInput
            value={replyText}
            onChangeText={setReplyText}
            placeholder="Write your reply..."
            placeholderTextColor={C.muted}
            multiline
            maxLength={500}
            style={[styles.replyInput, { color: C.text }]}
          />
          <TouchableOpacity
            onPress={sendReply}
            disabled={!replyText.trim() || sendingReply}
            style={[
              styles.postButton,
              { backgroundColor: replyText.trim() ? C.accent : C.border },
            ]}
          >
            {sendingReply
              ? <ActivityIndicator size="small" color="#FFFFFF" />
              : <Text style={styles.postButtonText}>Reply</Text>}
          </TouchableOpacity>
        </View>
      </View>

      {loadingReplies ? (
        <ActivityIndicator style={{ marginTop: 30 }} color={C.accent} />
      ) : replies.length === 0 ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: C.text }]}>No replies yet</Text>
          <Text style={[styles.emptyText, { color: C.muted }]}>Start the conversation.</Text>
        </View>
      ) : replies.map(reply => (
        <View key={reply.id} style={[styles.post, { borderBottomColor: C.border }]}>
          <TouchableOpacity onPress={() => openUserProfile(reply.user_id)}>
            <Avatar name={reply.author?.display_name} C={C} uri={reply.author?.avatar_url} />
          </TouchableOpacity>
          <View style={styles.postBody}>
            <TouchableOpacity
              style={styles.postHeader}
              onPress={() => openUserProfile(reply.user_id)}
            >
              <Text style={[styles.displayName, { color: C.text }]}>
                {reply.author?.display_name || 'VAYPE User'}
              </Text>
              <VerifiedBadge plan={reply.author?.subscription_plan} size={14} />
              <Text style={[styles.handle, { color: C.muted }]}>
                @{reply.author?.username || 'user'}
              </Text>
              <Text style={[styles.timestamp, { color: C.muted }]}>
                · {timeAgo(reply.created_at)}
              </Text>
            </TouchableOpacity>
            <Text style={[styles.postContent, { color: shellWhite ? '#0F1419' : C.text }]}>{reply.content}</Text>
          </View>
        </View>
      ))}
    </View>
    );
  };

  // X-style immersive video post (tap video in feed → this screen)
  const renderVideoPost = () => {
    const post = selectedPost;
    if (!post) return null;

    const author = post.author || {};
    const displayName = author.display_name || 'VAYPE User';
    const username = author.username || 'user';

    return (
      <View style={styles.videoPostPage}>
        {/* Top bar */}
        <View style={styles.videoPostTopBar}>
          <TouchableOpacity
            style={styles.videoPostIconBtn}
            onPress={() => setScreen('Home')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Icon name="arrow-back" size={22} color="#FFFFFF" C={C} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.videoPostIconBtn}
            onPress={() => openPostMenu(post)}
          >
            <Icon name="ellipsis-horizontal" size={22} color="#FFFFFF" C={C} />
          </TouchableOpacity>
        </View>

        {/* Video player with controls (like X detail) */}
        <View style={styles.videoPostPlayerWrap}>
          {post.media_url ? (
            <PostVideo
              uri={post.media_url}
              style={styles.videoPostPlayer}
              controls
              fullscreen
              muted={false}
              autoPlay
              contentFit="contain"
            />
          ) : null}
        </View>

        {/* Author + caption + actions (below video, like X) */}
        <View style={styles.videoPostMeta}>
          <View style={styles.videoPostAuthorRow}>
            <TouchableOpacity
              style={styles.videoPostAuthorIdentity}
              onPress={() => openUserProfile(post.user_id)}
              activeOpacity={0.8}
            >
              <Avatar name={displayName} size={40} C={C} uri={author.avatar_url} />
              <View style={styles.videoPostAuthorText}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={styles.videoPostName} numberOfLines={1}>
                    {displayName}
                  </Text>
                  <VerifiedBadge plan={author.subscription_plan} size={15} />
                </View>
                <Text style={styles.videoPostHandle} numberOfLines={1}>
                  @{username}
                </Text>
              </View>
            </TouchableOpacity>
            {renderFollowButton(post.user_id)}
          </View>

          {post.content ? (
            <Text style={styles.videoPostCaption}>{post.content}</Text>
          ) : null}

          {/* Pill action buttons — comment, repost, like, bookmark, share */}
          <View style={styles.videoPostActions}>
            <TouchableOpacity
              style={styles.videoPostActionPill}
              onPress={() => {
                setScreen('Discussion');
              }}
            >
              <Icon name="chatbubble-outline" size={18} color="#FFFFFF" C={C} />
              <Text style={styles.videoPostActionCount}>
                {countLabel(post.replyCount) || ''}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.videoPostActionPill}
              onPress={() => repost(post)}
            >
              <Icon name="repeat-outline" size={18} color="#FFFFFF" C={C} />
              <Text style={styles.videoPostActionCount}>
                {countLabel(post.repostCount) || ''}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.videoPostActionPill}
              onPress={() => toggleLike(post)}
            >
              <Icon
                name={post.liked ? 'heart' : 'heart-outline'}
                size={18}
                color={post.liked ? '#F05B85' : '#FFFFFF'}
                C={C}
              />
              <Text style={[
                styles.videoPostActionCount,
                post.liked && { color: '#F05B85' },
              ]}>
                {countLabel(post.likeCount) || ''}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.videoPostActionPill}
              onPress={() => toggleBookmark(post)}
            >
              <Icon
                name={post.bookmarked ? 'bookmark' : 'bookmark-outline'}
                size={18}
                color={post.bookmarked ? C.accent : '#FFFFFF'}
                C={C}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.videoPostActionPill}
              onPress={() => sharePost(post)}
            >
              <Icon name="share-outline" size={18} color="#FFFFFF" C={C} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const renderHeader = () => {
    // Home: X-style — centered V, no left app icon. Hides on scroll down.
    if (screen === 'Home' && !homeHeaderVisible) return null;

    if (screen === 'Home') {
      return (
        <View style={[styles.header, {
          borderBottomColor: C.border,
          justifyContent: 'center',
        }]}>
          <TouchableOpacity
            onPress={openSideDrawer}
            style={{ position: 'absolute', left: 14, top: 0, bottom: 0, justifyContent: 'center' }}
            hitSlop={8}
            accessibilityLabel="Open menu"
          >
            <Avatar
              name={profile?.display_name || 'VAYPE User'}
              size={32}
              C={C}
              uri={profile?.avatar_url}
            />
          </TouchableOpacity>
          <Text style={{
            color: darkMode ? '#FFFFFF' : '#0F1419',
            fontSize: 22,
            fontWeight: '900',
            fontStyle: 'italic',
            letterSpacing: 1,
          }}>V</Text>
          <TouchableOpacity
            onPress={() => setDarkMode(!darkMode)}
            style={{ position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center', padding: 6 }}
            hitSlop={8}
          >
            <Icon name={darkMode ? 'sunny-outline' : 'moon-outline'} size={22} color={C.text} C={C} />
          </TouchableOpacity>
        </View>
      );
    }

    // Default header for other screens (Explore, Notifications, Messages, etc.)
    return (
      <View style={[styles.header, { borderBottomColor: C.border }]}>
        <TouchableOpacity onPress={openSideDrawer} hitSlop={8} style={{ marginRight: 10 }}>
          <Avatar
            name={profile?.display_name || 'VAYPE User'}
            size={30}
            C={C}
            uri={profile?.avatar_url}
          />
        </TouchableOpacity>
        <Text style={{
          color: darkMode ? '#FFFFFF' : '#0F1419',
          fontSize: 20,
          fontWeight: '900',
          fontStyle: 'italic',
          flex: 1,
        }}>V</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.headerIcon} onPress={() => setDarkMode(!darkMode)}>
            <Icon name={darkMode ? 'sunny-outline' : 'moon-outline'} color={C.text} C={C} />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderSideDrawer = () => {
    // Always mounted so open/close animation + edge swipe work without Modal (better on Safari web)
    const followingCount = followingIds.length;
    const followersCount = profileCounts.followers || 0;
    const displayName = profile?.display_name || 'VAYPE User';
    const handle = profile?.username || 'user';

    // Side menu labels (exact product names)
    const menuSections = [
      {
        key: 'main',
        items: [
          { id: 'my_vaype', label: 'My VAYPE', icon: 'flash-outline', accent: true },
          { id: 'subscriptions', label: 'Subscriptions', icon: 'checkmark-circle-outline' },
          { id: 'long_reads', label: 'Long Reads', icon: 'book-outline' },
          { id: 'creator_hub', label: 'Creator Hub', icon: 'rocket-outline' },
          { id: 'your_space', label: 'Your Space', icon: 'planet-outline' },
        ],
      },
      {
        key: 'social',
        items: [
          { id: 'communities', label: 'Communities', icon: 'people-outline' },
          { id: 'vaype_spaces', label: 'VAYPE Spaces', icon: 'mic-outline' },
        ],
      },
      {
        key: 'money',
        items: [
          { id: 'earnings', label: 'Earning and payments', icon: 'cash-outline' },
          { id: 'wallet', label: 'Wallet', icon: 'wallet-outline' },
          { id: 'vaype_fund', label: 'VAYPE Fund', icon: 'trending-up-outline' },
          { id: 'vaype_awards', label: 'VAYPE Awards', icon: 'trophy-outline' },
        ],
      },
      {
        key: 'system',
        items: [
          { id: 'settings', label: 'Settings', icon: 'settings-outline' },
          { id: 'help', label: 'Help center', icon: 'help-circle-outline' },
        ],
      },
    ];

    const drawerTranslateX = sideDrawerAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [-SIDE_DRAWER_W, 0],
    });
    const backdropOpacity = sideDrawerAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0, 0.42],
    });

    // Full viewport height from the very top (X-style). Fixed on web so it
      // always pins to the top of the browser viewport while content scrolls inside.
      const drawerHeight = Platform.OS === 'web' ? '100dvh' : SCREEN_H;
      const drawerPosition = Platform.OS === 'web' ? 'fixed' : 'absolute';

    return (
      <View
        pointerEvents={sideDrawerOpen ? 'auto' : 'box-none'}
        style={{
          position: drawerPosition,
          top: 0,
          left: 0,
          right: 0,
          height: drawerHeight,
          minHeight: SCREEN_H,
          zIndex: 9999,
          elevation: 9999,
        }}
        {...(sideDrawerOpen ? edgeDrawerPan.panHandlers : {})}
      >
        {/* Dimmed backdrop — full screen height from top */}
        <Pressable
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            height: drawerHeight,
            minHeight: SCREEN_H,
          }}
          onPress={closeSideDrawer}
          pointerEvents={sideDrawerOpen ? 'auto' : 'none'}
        >
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              height: drawerHeight,
              minHeight: SCREEN_H,
              backgroundColor: '#000',
              opacity: backdropOpacity,
            }}
          />
        </Pressable>

        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            bottom: 0,
            width: SIDE_DRAWER_W,
            height: drawerHeight,
            minHeight: SCREEN_H,
            backgroundColor: darkMode ? '#0B0E15' : '#FFFFFF',
            transform: [{ translateX: drawerTranslateX }],
            borderRightWidth: StyleSheet.hairlineWidth,
            borderRightColor: C.border,
            shadowColor: '#000',
            shadowOpacity: darkMode ? 0.45 : 0.18,
            shadowRadius: 22,
            shadowOffset: { width: 8, height: 0 },
            elevation: 24,
            zIndex: 40,
            overflow: 'hidden',
          }}
        >
          {/* Drawer always mounts from top; scroll resets on open */}
          <View style={{ flex: 1, height: '100%' }}>
            <ScrollView
              ref={drawerScrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={{
                paddingTop: Platform.OS === 'web' ? 14 : 10,
                paddingBottom: 36 + WEB_BROWSER_CHROME,
                flexGrow: 1,
              }}
              showsVerticalScrollIndicator
              bounces
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              scrollEventThrottle={16}
            >
              {/* Profile header — X style */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={() => onSideMenuPress('profile')}
                style={{ paddingHorizontal: 22, paddingTop: 8, paddingBottom: 16 }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
                  <Avatar
                    name={displayName}
                    size={54}
                    C={C}
                    uri={profile?.avatar_url}
                  />
                  <TouchableOpacity
                    onPress={() => onSideMenuPress('profile')}
                    hitSlop={10}
                    style={{
                      width: 34, height: 34, borderRadius: 17,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: darkMode ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)',
                      alignItems: 'center', justifyContent: 'center',
                      backgroundColor: darkMode ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                    }}
                  >
                    <Icon name="person-add-outline" size={16} color={C.text} C={C} />
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                  <Text style={{
                    color: C.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3,
                  }} numberOfLines={1}>
                    {displayName}
                  </Text>
                  <VerifiedBadge plan={mySubscriptionPlan} size={16} />
                </View>
                <Text style={{ color: C.muted, fontSize: 14, marginTop: 2 }} numberOfLines={1}>
                  @{handle}
                </Text>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 14 }}>
                  <TouchableOpacity
                    onPress={() => {
                      closeSideDrawer();
                      setTimeout(() => loadPeople(user?.id, 'Following', 'Home'), 220);
                    }}
                    hitSlop={6}
                  >
                    <Text style={{ color: C.text, fontSize: 14 }}>
                      <Text style={{ fontWeight: '800' }}>{countLabel(followingCount) || '0'}</Text>
                      <Text style={{ color: C.muted }}> Following</Text>
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      closeSideDrawer();
                      setTimeout(() => loadPeople(user?.id, 'Followers', 'Home'), 220);
                    }}
                    hitSlop={6}
                  >
                    <Text style={{ color: C.text, fontSize: 14 }}>
                      <Text style={{ fontWeight: '800' }}>{countLabel(followersCount) || '0'}</Text>
                      <Text style={{ color: C.muted }}> Followers</Text>
                    </Text>
                  </TouchableOpacity>
                </View>
              </TouchableOpacity>

              {/* Soft full-width rule under profile (X-style) */}
              <View style={{
                height: 1,
                backgroundColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
                marginBottom: 6,
              }} />

              {menuSections.map((section, si) => (
                <View key={section.key} style={{ paddingVertical: 2 }}>
                  {section.items.map(item => (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() => onSideMenuPress(item.id)}
                      activeOpacity={0.6}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 20,
                        paddingHorizontal: 22,
                        paddingVertical: 15,
                      }}
                    >
                      <Icon
                        name={item.icon}
                        size={24}
                        color={item.accent ? C.accent : C.text}
                        C={C}
                      />
                      <Text style={{
                        color: C.text,
                        fontSize: 18,
                        fontWeight: '700',
                        letterSpacing: -0.25,
                        flex: 1,
                      }}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  {si < menuSections.length - 1 && (
                    <View style={{
                      height: 1,
                      backgroundColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
                      marginVertical: 8,
                      // Full width like X — no inset “ugly” short lines
                    }} />
                  )}
                </View>
              ))}

              {/* Web only: Download Android APK */}
              {Platform.OS === 'web' && (
                <>
                  <View style={{
                    height: 1,
                    backgroundColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
                    marginVertical: 8,
                  }} />
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => {
                      closeSideDrawer();
                      try {
                        if (Platform.OS === 'web' && typeof document !== 'undefined') {
                          const a = document.createElement('a');
                          a.href = ANDROID_APK_URL;
                          a.download = 'vaype.apk';
                          a.rel = 'noopener';
                          a.target = '_blank';
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                        } else {
                          Linking.openURL(ANDROID_APK_URL);
                        }
                      } catch (_) {
                        Linking.openURL(ANDROID_APK_URL).catch(() => {
                          Alert.alert('Download', 'Unable to start the Android download. Please try again.');
                        });
                      }
                    }}
                    style={{
                      marginHorizontal: 16,
                      marginTop: 4,
                      marginBottom: 8,
                      paddingVertical: 12,
                      paddingHorizontal: 14,
                      borderRadius: 14,
                      borderWidth: StyleSheet.hairlineWidth,
                      borderColor: darkMode ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)',
                      backgroundColor: darkMode ? 'rgba(112,92,246,0.12)' : 'rgba(112,92,246,0.08)',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                    }}
                  >
                    <Image
                      source={{ uri: ANDROID_DOWNLOAD_IMAGE }}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        backgroundColor: '#705CF6',
                      }}
                      resizeMode="cover"
                    />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{
                        color: C.text,
                        fontSize: 15,
                        fontWeight: '800',
                      }}>
                        Download Android App
                      </Text>
                      <Text style={{
                        color: C.muted,
                        fontSize: 12,
                        marginTop: 2,
                      }}>
                        Get the VAYPE APK for Android
                      </Text>
                    </View>
                    <Icon name="download-outline" size={22} color={PURPLE} C={C} />
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>

            <View style={{
              paddingHorizontal: 22, paddingVertical: 14,
              borderTopWidth: 1,
              borderTopColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <TouchableOpacity onPress={() => setDarkMode(!darkMode)} hitSlop={12} style={{ padding: 4 }}>
                <Icon name={darkMode ? 'sunny-outline' : 'moon-outline'} size={22} color={C.muted} C={C} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => onSideMenuPress('help')} hitSlop={12} style={{ padding: 4 }}>
                <Icon name="help-circle-outline" size={22} color={C.muted} C={C} />
              </TouchableOpacity>
            </View>
          </View>
        </Animated.View>
      </View>
    );
  };

  // X-style: hide header + footer on scroll down, show on scroll up (all native apps + web)
  const handleHomeScroll = (e) => {
    const y = e.nativeEvent.contentOffset.y;
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const diff = y - lastHomeScrollY.current;
    if (y < 16) {
      setHomeHeaderVisible(true);
      setBottomNavVisible(true);
    } else if (diff > 8) {
      // Scrolling down → hide header + footer
      if (homeHeaderVisible) setHomeHeaderVisible(false);
      if (bottomNavVisible) setBottomNavVisible(false);
    } else if (diff < -8) {
      // Scrolling up → show header + footer
      if (!homeHeaderVisible) setHomeHeaderVisible(true);
      if (!bottomNavVisible) setBottomNavVisible(true);
    }
    lastHomeScrollY.current = y;

    // Infinite scroll — load next page near bottom (X-style)
    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    if (distanceFromBottom < 420 && feedHasMoreRef.current && !feedLoadingMoreRef.current) {
      loadFeed({ append: true });
    }
  };

  // Animate bottom nav in/out
  useEffect(() => {
    Animated.timing(bottomNavAnim, {
      toValue: bottomNavVisible ? 0 : 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [bottomNavVisible, bottomNavAnim]);

  const handleProfileScroll = (e) => {
    const y = e.nativeEvent.contentOffset.y;
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    // Show sticky bar after scrolling past cover (~135) + some info
    setProfileStickyVisible(y > 160);
    lastProfileScrollY.current = y;

    const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    if (distanceFromBottom < 420 && !profileLoadingMoreRef.current) {
      if (profileTab === 'Posts' && profilePostsHasMoreRef.current) {
        loadProfileTimeline('Posts', { append: true });
      } else if (profileTab === 'Reposts' && profileRepostsHasMoreRef.current) {
        loadProfileTimeline('Reposts', { append: true });
      }
    }
  };

  const renderProfileStickyHeader = () => {
    if (!profileStickyVisible || screen !== 'Profile') return null;
    const postCount = (profileOwnPosts || []).length;
    return (
      <View style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 40,
        height: 54,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        backgroundColor: C.bg,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: C.border,
      }}>
        <TouchableOpacity onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })} hitSlop={10}>
          <Icon name="arrow-back" size={22} color={C.text} C={C} />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }} numberOfLines={1}>
            {profile?.display_name || 'VAYPE User'}
          </Text>
          <Text style={{ color: C.muted, fontSize: 12 }}>
            {postCount} {postCount === 1 ? 'post' : 'posts'}
          </Text>
        </View>
      </View>
    );
  };


  const renderMediaPicker = () => (
    <View style={styles.mediaPickerArea}>
      <TouchableOpacity
        style={[styles.mediaPickerButton, { backgroundColor: 'rgba(29,155,240,0.12)' }]}
        onPress={pickPostMedia}
        disabled={publishing || mediaUploading}
      >
        <Icon name="images-outline" size={20} color={X_BLUE} C={C} />
        <Text style={[styles.mediaPickerText, { color: X_BLUE }]}>
          Photo / Video
        </Text>
      </TouchableOpacity>

      {selectedMedia && (
        <View style={styles.mediaPreviewWrap}>
          {selectedMedia.type === 'video' ? (
            <PostVideo uri={selectedMedia.uri} style={styles.mediaPreview} />
          ) : (
            <Image
              source={{ uri: selectedMedia.uri }}
              style={styles.mediaPreview}
              resizeMode="cover"
            />
          )}

          <TouchableOpacity
            style={styles.removeMediaButton}
            onPress={() => setSelectedMedia(null)}
            disabled={publishing}
          >
            <Icon name="close-circle" size={27} color="#FFFFFF" C={C} />
          </TouchableOpacity>

          <View style={styles.mediaTypeLabel}>
            <Text style={styles.mediaTypeLabelText}>
              {selectedMedia.type === 'video' ? 'VIDEO' : 'PHOTO'}
            </Text>
          </View>
        </View>
      )}
    </View>
  );

  const renderFeed = () => {
    const filtered = posts.filter(post => {
      // Community posts stay in Communities only
      if (post.community_id || post.community?.id) return false;
      const targetId = post.repost_of_id || post.id;
      const authorId = post.user_id;
      const originalAuthorId = post.originalPost?.user_id;
      if (hiddenPostIds.includes(targetId) || hiddenPostIds.includes(post.id)) return false;
      if (mutedIds.includes(authorId) || (originalAuthorId && mutedIds.includes(originalAuthorId))) return false;
      if (blockedIds.includes(authorId) || (originalAuthorId && blockedIds.includes(originalAuthorId))) return false;
      return true;
    });
    const visiblePosts = feedTab === 'Following'
      ? filtered.filter(post => followingIds.includes(post.user_id))
      : filtered;

    return (
      <>
        <View style={[styles.feedTabs, { borderBottomColor: C.border }]}>
          {['For You', 'Following'].map(tab => (
            <TouchableOpacity
              key={tab}
              style={styles.feedTab}
              onPress={() => setFeedTab(tab)}
            >
              <Text style={[
                styles.feedTabText,
                { color: feedTab === tab ? C.text : C.muted },
              ]}>
                {tab}
              </Text>
              {feedTab === tab && (
                <View style={[styles.activeLine, { backgroundColor: C.accent }]} />
              )}
            </TouchableOpacity>
          ))}
        </View>

        <View style={[styles.composer, { borderBottomColor: C.border }]}>
          <Avatar name={profile?.display_name || 'VAYPE User'} C={C} uri={profile?.avatar_url} />
          <View style={styles.composerBody}>
            <TextInput
              ref={composerInputRef}
              value={composer}
              onChangeText={updateComposerText}
              placeholder="What's happening?"
              placeholderTextColor={C.muted}
              multiline
              underlineColorAndroid="transparent"
              maxLength={500}
              style={[styles.composerInput, { color: C.text }]}
            />
            {!!composer && (
              <Text style={[styles.postContent, { color: C.text, marginTop: 4 }]}>
                {composer.split(/(https?:\/\/[^\s<>"']+|#[\w\u0600-\u06FF]+)/gi).map((part, i) => {
                  if (/^https?:\/\//i.test(part) || /^#[\w\u0600-\u06FF]+$/i.test(part)) {
                    return <Text key={i} style={{ color: X_BLUE }}>{part}</Text>;
                  }
                  return <Text key={i} style={{ color: C.text }}>{part}</Text>;
                })}
              </Text>
            )}
            {hashtagSuggestions.length > 0 && (
              <View style={{
                marginTop: 8, borderWidth: 1, borderColor: C.border, borderRadius: 12,
                backgroundColor: C.surface, overflow: 'hidden',
              }}>
                {hashtagSuggestions.map((tag, idx) => (
                  <TouchableOpacity
                    key={tag}
                    onPress={() => insertHashtagSuggestion(tag)}
                    style={{
                      paddingHorizontal: 14, paddingVertical: 11,
                      borderBottomWidth: idx === hashtagSuggestions.length - 1 ? 0 : StyleSheet.hairlineWidth,
                      borderBottomColor: C.border,
                    }}
                  >
                    <Text style={{ color: X_BLUE, fontSize: 15, fontWeight: '600' }}>
                      {tag.startsWith('#') ? tag : `#${tag}`}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {renderMediaPicker()}

            <View style={styles.composerBottom}>
              <Text style={[styles.composerHint, { color: C.muted }]}>
                Share your thoughts with the world.
              </Text>
              <TouchableOpacity
                onPress={publishPost}
                disabled={(!composer.trim() && !selectedMedia) || publishing}
                style={[
                  styles.postButton,
                  { backgroundColor: (composer.trim() || selectedMedia) ? X_BLUE : C.border },
                ]}
              >
                {publishing
                  ? <ActivityIndicator color="#FFFFFF" size="small" />
                  : <Text style={styles.postButtonText}>Post</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {loading && posts.length === 0 ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={C.accent} size="large" />
        ) : visiblePosts.length === 0 ? (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: C.surface }]}>
              <Icon
                name={feedTab === 'Following' ? 'people-outline' : 'planet-outline'}
                size={30}
                color={C.accent}
                C={C}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: C.text }]}>
              {feedTab === 'Following'
                ? 'Your Following feed is quiet.'
                : 'Your world starts here.'}
            </Text>
            <Text style={[styles.emptyText, { color: C.muted }]}>
              {feedTab === 'Following'
                ? 'Follow accounts to see their posts here.'
                : 'Be the first to share something with the VAYPE community.'}
            </Text>
          </View>
        ) : (
          <>
            {visiblePosts.map(renderPost)}
            {feedLoadingMore ? (
              <ActivityIndicator style={{ marginVertical: 20 }} color={C.accent} />
            ) : feedHasMore ? (
              <TouchableOpacity
                onPress={() => loadFeed({ append: true })}
                style={{ paddingVertical: 18, alignItems: 'center' }}
              >
                <Text style={{ color: C.accent, fontWeight: '700', fontSize: 13 }}>Load more</Text>
              </TouchableOpacity>
            ) : (
              <Text style={{ color: C.muted, textAlign: 'center', paddingVertical: 16, fontSize: 12 }}>
                You’re all caught up
              </Text>
            )}
          </>
        )}
      </>
    );
  };

  const renderComposer = () => {
    const q = quotePost;
    const qAuthor = q?.author || {};
    const qName = qAuthor.display_name || qAuthor.username || 'User';
    const qHandle = qAuthor.username || 'user';
    const canPost = Boolean(composer.trim() || selectedMedia || q);

    return (
      <View style={styles.composePage}>
        <View style={styles.composeHeader}>
          <TouchableOpacity
            onPress={() => {
              setComposer('');
              setSelectedMedia(null);
              setQuotePost(null);
              setScreen('Home');
            }}
            style={styles.composeClose}
          >
            <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>Cancel</Text>
          </TouchableOpacity>
          <Text style={[styles.composeTitle, { color: C.text }]}>
            {q ? 'Quote' : 'Create post'}
          </Text>
          <TouchableOpacity
            onPress={publishPost}
            disabled={!canPost || publishing}
            style={[
              styles.composePostButtonTop,
              {
                backgroundColor: canPost && !publishing ? X_BLUE : 'rgba(29,155,240,0.4)',
              },
            ]}
          >
            {publishing ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.composePostButtonTopText}>Post</Text>
            )}
          </TouchableOpacity>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
          <View style={styles.composeContent}>
            <Avatar
              name={profile?.display_name || 'VAYPE User'}
              size={44}
              C={C}
              uri={profile?.avatar_url}
            />
            <View style={{ flex: 1, minHeight: 180 }}>
              <TextInput
                value={composer}
                onChangeText={updateComposerText}
                placeholder={q ? 'Add a comment' : "What's happening?"}
                placeholderTextColor={C.muted}
                multiline
                autoFocus
                maxLength={500}
                underlineColorAndroid="transparent"
                style={[styles.composeInput, { color: C.text }]}
              />
              {!!composer && (
                <Text style={[styles.postContent, { color: C.text, marginTop: 8 }]}>
                  {composer.split(/(https?:\/\/[^\s<>"']+|#[\w\u0600-\u06FF]+)/gi).map((part, i) => {
                    if (/^https?:\/\//i.test(part) || /^#[\w\u0600-\u06FF]+$/i.test(part)) {
                      return <Text key={i} style={{ color: X_BLUE }}>{part}</Text>;
                    }
                    return <Text key={i} style={{ color: C.text }}>{part}</Text>;
                  })}
                </Text>
              )}
              {hashtagSuggestions.length > 0 && (
                <View style={{
                  marginTop: 10, borderWidth: 1, borderColor: C.border, borderRadius: 12,
                  backgroundColor: C.surface, overflow: 'hidden',
                }}>
                  {hashtagSuggestions.map((tag, idx) => (
                    <TouchableOpacity
                      key={tag}
                      onPress={() => insertHashtagSuggestion(tag)}
                      style={{
                        paddingHorizontal: 14, paddingVertical: 12,
                        borderBottomWidth: idx === hashtagSuggestions.length - 1 ? 0 : StyleSheet.hairlineWidth,
                        borderBottomColor: C.border,
                      }}
                    >
                      <Text style={{ color: X_BLUE, fontSize: 15, fontWeight: '600' }}>
                        {tag.startsWith('#') ? tag : `#${tag}`}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </View>

          {q ? (
            <View style={[styles.quoteCard, { borderColor: C.border, backgroundColor: C.card }]}>
              <View style={styles.quoteCardHeader}>
                <Avatar name={qName} size={28} C={C} uri={qAuthor.avatar_url} />
                <Text style={[styles.quoteCardName, { color: C.text }]} numberOfLines={1}>
                  {qName}
                  <VerifiedBadge plan={qAuthor.subscription_plan} size={13} />
                  {' '}
                  <Text style={{ color: C.muted, fontWeight: '400' }}>@{qHandle}</Text>
                  {q.created_at ? (
                    <Text style={{ color: C.muted, fontWeight: '400' }}>
                      {' · '}{timeAgo(q.created_at)}
                    </Text>
                  ) : null}
                </Text>
                <TouchableOpacity onPress={() => setQuotePost(null)} hitSlop={10}>
                  <Icon name="close" size={18} color={C.muted} C={C} />
                </TouchableOpacity>
              </View>
              {!!q.content && (
                <Text style={[styles.quoteCardText, { color: C.text }]} numberOfLines={5}>
                  {q.content}
                </Text>
              )}
              {q.media_url ? (
                q.media_type === 'video' ? (
                  <View style={[styles.quoteCardMedia, { alignItems: 'center', justifyContent: 'center' }]}>
                    <Icon name="play-circle" size={36} color="#FFFFFF" C={C} />
                  </View>
                ) : (
                  <Image
                    source={{ uri: q.media_url }}
                    style={styles.quoteCardMedia}
                    resizeMode="cover"
                  />
                )
              ) : null}
            </View>
          ) : null}

          {!q ? renderMediaPicker() : null}
        </ScrollView>

        <View style={styles.composeFooter}>
          <Text style={[styles.composeHint, { color: C.muted }]}>
            {composer.length}/500
          </Text>
          <Text style={[styles.composeHint, { color: C.muted }]}>
            {q ? 'Quoting post' : 'Post to VAYPE'}
          </Text>
        </View>
      </View>
    );
  };



  const extractHashtagsFromText = (text) => {
    if (!text) return [];
    const matches = String(text).match(/#[\w\u0600-\u06FF]{2,40}/g) || [];
    return matches.map(t => t.replace(/^#/, ''));
  };

  const scorePostForTopic = (content, topic, category) => {
    const c = String(content || '').toLowerCase();
    if (!c) return 0;
    const topicKey = String(topic || '').replace(/^#/, '').toLowerCase().trim();
    if (!topicKey) return 0;
    let score = 0;
    if (c.includes(`#${topicKey}`)) score += 8;
    try {
      if (new RegExp(`\\b${topicKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(c)) score += 5;
      else if (c.includes(topicKey)) score += 2;
    } catch (e) {
      if (c.includes(topicKey)) score += 2;
    }
    if (category && category !== 'Trending') {
      const catKey = String(category).split(/[\s&]+/)[0].toLowerCase();
      if (catKey.length > 2 && c.includes(catKey)) score += 1;
    }
    return score;
  };

  const loadExploreData = useCallback(async () => {
    if (!user?.id) return;
    setExploreLoading(true);
    try {
      // People to follow: profiles not me, not already following
      const { data: profiles } = await supabase
        .from('profiles')
        .select('id,username,display_name,avatar_url,bio')
        .neq('id', user.id)
        .limit(30);
      let suggestions = (profiles || [])
        .filter(p => !followingIds.includes(p.id))
        .slice(0, 12);
      try {
        const planMap = await fetchSubscriptionPlans(suggestions.map(p => p.id));
        suggestions = suggestions.map(p => ({
          ...p,
          subscription_plan: planMap[p.id] || null,
        }));
      } catch (_) {}
      setExplorePeople(suggestions);

      // Recent posts for dynamic topics (last 48h, fall back to latest)
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
      const { data: recent } = await supabase
        .from('posts')
        .select('content,created_at')
        .is('parent_post_id', null)
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(250);

      let allRecent = recent || [];
      if (allRecent.length < 20) {
        const { data: more } = await supabase
          .from('posts')
          .select('content,created_at')
          .is('parent_post_id', null)
          .order('created_at', { ascending: false })
          .limit(250);
        allRecent = more || allRecent;
      }

      const tagCounts = {};
      allRecent.forEach(p => {
        extractHashtagsFromText(p.content).forEach(tag => {
          const key = tag.toLowerCase();
          tagCounts[key] = (tagCounts[key] || 0) + 1;
        });
      });

      const categories = Object.keys(EXPLORE_TOPIC_SEEDS);
      const nextDynamic = {};
      const categoryTrends = [];

      categories.forEach(cat => {
        const seeds = EXPLORE_TOPIC_SEEDS[cat] || [cat];
        const seedKeys = seeds.map(s => String(s).replace(/^#/, '').toLowerCase());
        const scored = [];

        seeds.forEach(seed => {
          const key = String(seed).replace(/^#/, '').toLowerCase();
          let count = 0;
          allRecent.forEach(p => {
            if (scorePostForTopic(p.content, key, cat) > 0) count += 1;
          });
          count += (tagCounts[key] || 0);
          scored.push({
            title: seed.startsWith('#') ? seed : (key.length ? seed : seed),
            raw: seed,
            count,
          });
        });

        Object.keys(tagCounts).forEach(tag => {
          if (seedKeys.includes(tag)) return;
          const related = cat === 'Trending'
            || seedKeys.some(s => tag.includes(s) || s.includes(tag))
            || String(cat).toLowerCase().split(/[\s&]+/).some(part => part.length > 2 && tag.includes(part));
          if (related && tagCounts[tag] > 0) {
            scored.push({ title: `#${tag}`, raw: tag, count: tagCounts[tag] });
          }
        });

        scored.sort((a, b) => b.count - a.count);
        const seen = new Set();
        const top10 = [];
        for (const item of scored) {
          const k = String(item.raw).replace(/^#/, '').toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          top10.push(item.title);
          if (top10.length >= 10) break;
        }
        if (top10.length < 3) {
          seeds.forEach(s => {
            if (top10.length >= 10) return;
            if (!top10.some(t => String(t).replace(/^#/, '').toLowerCase() === String(s).replace(/^#/, '').toLowerCase())) {
              top10.push(s);
            }
          });
        }
        nextDynamic[cat] = top10;

        const best = top10[0] || seeds[0];
        const bestKey = String(best).replace(/^#/, '').toLowerCase();
        const postsCount = allRecent.filter(p => scorePostForTopic(p.content, bestKey, cat) > 0).length
          + (tagCounts[bestKey] || 0);
        categoryTrends.push({
          id: `${cat}-${bestKey}`,
          title: best,
          category: cat,
          posts: postsCount,
          posts24: postsCount,
        });
      });

      categoryTrends.sort((a, b) => b.posts - a.posts);
      setDynamicCategoryTopics(nextDynamic);
      setExploreTrends(categoryTrends);

    } catch (e) {
      console.log('loadExploreData', e?.message);
    } finally {
      setExploreLoading(false);
    }
  }, [user?.id, followingIds]);

  const runExploreSearch = useCallback(async (q) => {
    const query = (q || '').trim();
    if (!query) {
      setSearchPeople([]);
      setSearchPosts([]);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    try {
      const like = `%${query}%`;
      const [peopleRes, postsRes] = await Promise.all([
        supabase.from('profiles')
          .select('id,username,display_name,avatar_url,bio')
          .or(`username.ilike.${like},display_name.ilike.${like}`)
          .limit(15),
        supabase.from('posts')
          .select('*')
          .is('parent_post_id', null)
          .ilike('content', like)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      setSearchPeople(peopleRes.data || []);
      const rows = postsRes.data || [];
      const uids = [...new Set(rows.map(r => r.user_id))];
      let map = {};
      if (uids.length) {
        const { data: profs } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url').in('id', uids);
        (profs || []).forEach(p => { map[p.id] = p; });
      }
      const ids = rows.map(r => r.id);
      let likeCounts = {};
      let replyCounts = {};
      let repostCounts = {};
      let likedIds = [];
      if (ids.length && user?.id) {
        const [likesRes, myLikesRes, repliesRes, repostsRes] = await Promise.all([
          supabase.from('likes').select('post_id').in('post_id', ids),
          supabase.from('likes').select('post_id').eq('user_id', user.id).in('post_id', ids),
          supabase.from('posts').select('parent_post_id').in('parent_post_id', ids),
          supabase.from('posts').select('repost_of_id').in('repost_of_id', ids),
        ]);
        (likesRes.data || []).forEach(r => { likeCounts[r.post_id] = (likeCounts[r.post_id] || 0) + 1; });
        likedIds = (myLikesRes.data || []).map(r => r.post_id);
        (repliesRes.data || []).forEach(r => { replyCounts[r.parent_post_id] = (replyCounts[r.parent_post_id] || 0) + 1; });
        (repostsRes.data || []).forEach(r => { repostCounts[r.repost_of_id] = (repostCounts[r.repost_of_id] || 0) + 1; });
      }
      setSearchPosts(rows.map(p => ({
        ...p,
        author: map[p.user_id] || { display_name: 'VAYPE User', username: 'user' },
        liked: likedIds.includes(p.id),
        bookmarked: false,
        likeCount: likeCounts[p.id] || 0,
        replyCount: replyCounts[p.id] || 0,
        repostCount: repostCounts[p.id] || 0,
      })));
    } catch (e) {
      console.log('runExploreSearch', e?.message);
    } finally {
      setSearchLoading(false);
    }
  }, []);


  const loadExploreTopicPosts = useCallback(async (category, topic) => {
    setExploreTopicLoading(true);
    try {
      const topicKey = String(topic || '').replace(/^#/, '').trim();
      const { data, error } = await supabase
        .from('posts')
        .select('id,user_id,content,media_url,media_type,parent_post_id,repost_of_id,community_id,created_at')
        .is('parent_post_id', null)
        .order('created_at', { ascending: false })
        .limit(40);
      if (error) throw error;

      const pool = data || [];
      // Rank by relevance to the selected topic
      let ranked = pool
        .map(p => ({ post: p, score: scorePostForTopic(p.content, topicKey, category) }))
        .filter(x => x.score > 0)
        .sort((a, b) => b.score - a.score || new Date(b.post.created_at) - new Date(a.post.created_at));

      // If sparse, try sibling topics in the same category
      if (ranked.length < 5) {
        const siblings = (dynamicCategoryTopics[category] || EXPLORE_TOPIC_SEEDS[category] || [])
          .map(t => String(t).replace(/^#/, ''))
          .filter(t => t && t.toLowerCase() !== topicKey.toLowerCase())
          .slice(0, 4);
        const extra = pool
          .map(p => {
            let best = 0;
            siblings.forEach(s => {
              best = Math.max(best, scorePostForTopic(p.content, s, category));
            });
            return { post: p, score: best };
          })
          .filter(x => x.score > 0);
        const seen = new Set(ranked.map(r => r.post.id));
        extra.forEach(x => {
          if (!seen.has(x.post.id)) {
            ranked.push(x);
            seen.add(x.post.id);
          }
        });
        ranked.sort((a, b) => b.score - a.score || new Date(b.post.created_at) - new Date(a.post.created_at));
      }

      let rows = ranked.map(r => r.post).slice(0, 30);
      if (rows.length < 3) {
        rows = pool.slice(0, 15);
      }

      const uids = [...new Set(rows.map(r => r.user_id))];
      const ids = rows.map(r => r.id);
      let map = {};
      let likeCounts = {};
      let replyCounts = {};
      let repostCounts = {};
      let likedIds = [];
      let bookmarkedIds = [];

      if (uids.length) {
        const { data: profs } = await supabase.from('profiles')
          .select('id,username,display_name,avatar_url').in('id', uids);
        const __subMap = await fetchSubscriptionPlans(uids);
        (profs || []).forEach(p => { map[p.id] = { ...p, subscription_plan: __subMap[p.id] || null }; });
      }
      if (ids.length && user?.id) {
        const [likesRes, myLikesRes, repliesRes, repostsRes, bookmarksRes] = await Promise.all([
          supabase.from('likes').select('post_id').in('post_id', ids),
          supabase.from('likes').select('post_id').eq('user_id', user.id).in('post_id', ids),
          supabase.from('posts').select('parent_post_id').in('parent_post_id', ids),
          supabase.from('posts').select('repost_of_id').in('repost_of_id', ids),
          supabase.from('bookmarks').select('post_id').eq('user_id', user.id).in('post_id', ids),
        ]);
        (likesRes.data || []).forEach(r => { likeCounts[r.post_id] = (likeCounts[r.post_id] || 0) + 1; });
        likedIds = (myLikesRes.data || []).map(r => r.post_id);
        (repliesRes.data || []).forEach(r => { replyCounts[r.parent_post_id] = (replyCounts[r.parent_post_id] || 0) + 1; });
        (repostsRes.data || []).forEach(r => { repostCounts[r.repost_of_id] = (repostCounts[r.repost_of_id] || 0) + 1; });
        bookmarkedIds = (bookmarksRes.data || []).map(r => r.post_id);
      }

      setExploreTopicPosts(rows.map(p => ({
        ...p,
        author: map[p.user_id] || { display_name: 'VAYPE User', username: 'user', subscription_plan: null },
        liked: likedIds.includes(p.id),
        bookmarked: bookmarkedIds.includes(p.id),
        likeCount: likeCounts[p.id] || 0,
        replyCount: replyCounts[p.id] || 0,
        repostCount: repostCounts[p.id] || 0,
      })));
    } catch (e) {
      console.log('loadExploreTopicPosts', e?.message);
      setExploreTopicPosts([]);
    } finally {
      setExploreTopicLoading(false);
    }
  }, [user?.id, dynamicCategoryTopics]);

  // Explore: refresh dynamic top topics every 5 minutes while on Explore
  useEffect(() => {
    if (screen !== 'Explore' || !user?.id) {
      if (exploreRefreshTimerRef.current) {
        clearInterval(exploreRefreshTimerRef.current);
        exploreRefreshTimerRef.current = null;
      }
      return undefined;
    }
    loadExploreData();
    exploreRefreshTimerRef.current = setInterval(() => {
      loadExploreData();
      if (exploreMainTab === 'Trending') {
        const cat = selectedExploreCategory || 'Trending';
        const list = dynamicCategoryTopics[cat]?.length
          ? dynamicCategoryTopics[cat]
          : (EXPLORE_TOPIC_SEEDS[cat] || ['Today']);
        const topic = selectedExploreTopic || list[0];
        if (topic) loadExploreTopicPosts(cat, topic);
      }
    }, 5 * 60 * 1000);
    return () => {
      if (exploreRefreshTimerRef.current) {
        clearInterval(exploreRefreshTimerRef.current);
        exploreRefreshTimerRef.current = null;
      }
    };
  }, [screen, user?.id, exploreMainTab, selectedExploreCategory, selectedExploreTopic, loadExploreData, loadExploreTopicPosts]);

  const renderExplore = () => {
    const isSearching = Boolean(searchText.trim());
    const topics = (dynamicCategoryTopics[selectedExploreCategory]?.length
      ? dynamicCategoryTopics[selectedExploreCategory]
      : (EXPLORE_TOPIC_SEEDS[selectedExploreCategory] || EXPLORE_TOPIC_SEEDS.Trending));
    const activeTopic = selectedExploreTopic || topics[0] || 'Trending';

    const selectCategory = (cat) => {
      setSelectedExploreCategory(cat.id);
      const list = (dynamicCategoryTopics[cat.id]?.length
        ? dynamicCategoryTopics[cat.id]
        : (EXPLORE_TOPIC_SEEDS[cat.id] || [cat.id]));
      const first = list[0];
      setSelectedExploreTopic(first);
      setSearchText('');
      loadExploreTopicPosts(cat.id, first);
    };

    const selectTopic = (topic) => {
      setSelectedExploreTopic(topic);
      setSearchText('');
      loadExploreTopicPosts(selectedExploreCategory, topic);
    };

    return (
      <View style={{ flex: 1, minHeight: 560 }}>
        {/* Search */}
        <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, flexDirection: 'row', alignItems: 'center' }}>
          <View style={{
            flex: 1, height: 42, borderRadius: 21, backgroundColor: C.input,
            flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8,
            borderWidth: 1, borderColor: C.border,
          }}>
            <Icon name="search" size={18} color={C.muted} C={C} />
            <TextInput
              value={searchText}
              onChangeText={(t) => { setSearchText(t); runExploreSearch(t); }}
              placeholder="Search"
              placeholderTextColor={C.muted}
              style={{ flex: 1, color: C.text, fontSize: 15, paddingVertical: 8 }}
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
            />
            {!!searchText && (
              <TouchableOpacity onPress={() => { setSearchText(''); runExploreSearch(''); }} hitSlop={8}>
                <Icon name="close-circle" size={18} color={C.muted} C={C} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Main tabs: Trending first, Explore second */}
        {!isSearching && (
          <View style={{
            flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
            marginBottom: 4,
          }}>
            {['Trending', 'Explore'].map(tab => (
              <TouchableOpacity
                key={tab}
                onPress={() => {
                  setExploreMainTab(tab);
                  if (tab === 'Trending') {
                    const cat = selectedExploreCategory || 'Trending';
                    const list = dynamicCategoryTopics[cat]?.length
                      ? dynamicCategoryTopics[cat]
                      : (EXPLORE_TOPIC_SEEDS[cat] || ['Today']);
                    const topic = selectedExploreTopic || list[0];
                    loadExploreTopicPosts(cat, topic);
                  } else {
                    loadExploreData();
                  }
                }}
                style={{ flex: 1, alignItems: 'center', paddingVertical: 12, position: 'relative' }}
              >
                <Text style={{
                  color: exploreMainTab === tab ? C.text : C.muted,
                  fontWeight: exploreMainTab === tab ? '800' : '600',
                  fontSize: 15,
                }}>{tab}</Text>
                {exploreMainTab === tab && (
                  <View style={{
                    position: 'absolute', bottom: 0, width: 56, height: 3, borderRadius: 2, backgroundColor: C.accent,
                  }} />
                )}
              </TouchableOpacity>
            ))}
          </View>
        )}

        {isSearching ? (
          <View>
            {searchLoading ? (
              <ActivityIndicator color={C.accent} style={{ marginTop: 36 }} />
            ) : (
              <>
                {searchPeople.length > 0 && (
                  <View>
                    <Text style={{ color: C.text, fontWeight: '800', fontSize: 17, paddingHorizontal: 16, marginBottom: 6 }}>People</Text>
                    {searchPeople.map(p => (
                      <TouchableOpacity
                        key={p.id}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border }}
                        onPress={() => openUserProfile(p.id)}
                      >
                        <Avatar name={p.display_name} size={44} C={C} uri={p.avatar_url} />
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Text style={{ color: C.text, fontWeight: '800' }} numberOfLines={1}>{p.display_name}</Text>
                            <VerifiedBadge plan={p.subscription_plan} size={14} />
                          </View>
                          <Text style={{ color: C.muted, fontSize: 13 }}>@{p.username}</Text>
                        </View>
                        {p.id !== user?.id && (
                          <TouchableOpacity
                            onPress={() => toggleFollow(p.id)}
                            style={{
                              paddingHorizontal: 14, height: 32, borderRadius: 16,
                              backgroundColor: followingIds.includes(p.id) ? 'transparent' : C.text,
                              borderWidth: followingIds.includes(p.id) ? 1 : 0, borderColor: C.border,
                              alignItems: 'center', justifyContent: 'center',
                            }}
                          >
                            <Text style={{ color: followingIds.includes(p.id) ? C.text : (darkMode ? '#000' : '#fff'), fontWeight: '800', fontSize: 12 }}>
                              {followingIds.includes(p.id) ? 'Following' : 'Follow'}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
                {searchPosts.length > 0 && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={{ color: C.text, fontWeight: '800', fontSize: 17, paddingHorizontal: 16, marginBottom: 4 }}>Posts</Text>
                    {searchPosts.map(p => renderPost(p))}
                  </View>
                )}
                {!searchPeople.length && !searchPosts.length && (
                  <View style={styles.empty}>
                    <Text style={[styles.emptyTitle, { color: C.text }]}>No results</Text>
                    <Text style={[styles.emptyText, { color: C.muted }]}>Try another keyword or @handle.</Text>
                  </View>
                )}
              </>
            )}
          </View>
        ) : exploreMainTab === 'Explore' ? (
          <View>
            {/* Top topics */}
            <Text style={{ color: C.text, fontWeight: '900', fontSize: 20, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
              Topics
            </Text>
            {(exploreTrends || []).length === 0 ? (
              <Text style={{ color: C.muted, paddingHorizontal: 16, marginBottom: 12, fontSize: 13 }}>
                Topics appear as the community posts more.
              </Text>
            ) : (
              (exploreTrends || []).slice(0, 12).map((t, i) => (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => {
                    setExploreMainTab('Trending');
                    setSelectedExploreCategory(t.category);
                    setSelectedExploreTopic(t.title);
                    loadExploreTopicPosts(t.category, t.title);
                  }}
                  style={{
                    paddingHorizontal: 16, paddingVertical: 12,
                    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={{ color: C.muted, fontSize: 12 }}>{i + 1} · {t.category}</Text>
                  <Text style={{ color: C.text, fontWeight: '800', fontSize: 15, marginTop: 2 }}>{t.title}</Text>
                  <Text style={{ color: C.muted, fontSize: 12, marginTop: 3 }}>
                    {t.posts != null ? t.posts : 0} posts
                  </Text>
                </TouchableOpacity>
              ))
            )}

            {/* Who to follow */}
            <Text style={{ color: C.text, fontWeight: '900', fontSize: 20, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 }}>
              Who to follow
            </Text>
            {explorePeople.length === 0 ? (
              <Text style={{ color: C.muted, paddingHorizontal: 16, fontSize: 13, marginBottom: 24 }}>
                No suggestions right now.
              </Text>
            ) : (
              explorePeople.map(p => (
                <TouchableOpacity
                  key={p.id}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }}
                  onPress={() => openUserProfile(p.id)}
                  activeOpacity={0.7}
                >
                  <Avatar name={p.display_name} size={44} C={C} uri={p.avatar_url} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={{ color: C.text, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>{p.display_name || 'User'}</Text>
                      <VerifiedBadge plan={p.subscription_plan} size={14} />
                    </View>
                    <Text style={{ color: C.muted, fontSize: 13 }} numberOfLines={1}>@{p.username || 'user'}</Text>
                    {!!p.bio && <Text style={{ color: C.muted, fontSize: 13, marginTop: 2 }} numberOfLines={2}>{p.bio}</Text>}
                  </View>
                  <TouchableOpacity
                    onPress={() => toggleFollow(p.id)}
                    style={{
                      paddingHorizontal: 14, height: 32, borderRadius: 16,
                      backgroundColor: followingIds.includes(p.id) ? 'transparent' : C.text,
                      borderWidth: followingIds.includes(p.id) ? 1 : 0, borderColor: C.border,
                      alignItems: 'center', justifyContent: 'center',
                    }}
                  >
                    <Text style={{
                      color: followingIds.includes(p.id) ? C.text : (darkMode ? '#000' : '#fff'),
                      fontWeight: '800', fontSize: 12,
                    }}>
                      {followingIds.includes(p.id) ? 'Following' : 'Follow'}
                    </Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              ))
            )}
            <View style={{ height: 40 }} />
          </View>
        ) : (
          /* Trending tab */
          <View>
            {/* Category cards */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 12, gap: 10, paddingTop: 8 }}
              style={{ flexGrow: 0, marginBottom: 12 }}
            >
              {EXPLORE_CATEGORY_CARDS.map(cat => {
                const selected = selectedExploreCategory === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    activeOpacity={0.9}
                    onPress={() => selectCategory(cat)}
                    style={{
                      width: 118, height: 88, borderRadius: 14, overflow: 'hidden',
                      borderWidth: selected ? 2 : 0, borderColor: '#FFFFFF',
                      backgroundColor: '#1a1f2e',
                    }}
                  >
                    <Image source={{ uri: cat.image }} style={{ width: '100%', height: '100%', backgroundColor: '#292342' }} resizeMode="cover" />
                    <View style={{
                      position: 'absolute', left: 0, right: 0, bottom: 0, top: 0,
                      backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end', padding: 8,
                    }}>
                      <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{cat.label}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Top 10 topics for selected category */}
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 15, paddingHorizontal: 16, marginBottom: 8 }}>
              Topics · {selectedExploreCategory}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingBottom: 8 }}
              style={{ flexGrow: 0 }}
            >
              {(topics || []).slice(0, 10).map(topic => {
                const on = activeTopic === topic;
                return (
                  <TouchableOpacity
                    key={topic}
                    onPress={() => selectTopic(topic)}
                    style={{
                      paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18,
                      backgroundColor: on ? C.text : C.input,
                      borderWidth: on ? 0 : 1, borderColor: C.border,
                    }}
                  >
                    <Text style={{
                      color: on ? (darkMode ? '#000' : '#fff') : C.text,
                      fontWeight: '700', fontSize: 13,
                    }}>{topic}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Genre label above posts */}
            <View style={{
              paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8,
              borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            }}>
              <Text style={{ color: C.text, fontWeight: '800', fontSize: 17 }}>{activeTopic}</Text>
              <Text style={{ color: C.muted, fontSize: 12, fontWeight: '600' }}>{selectedExploreCategory}</Text>
            </View>

            {exploreTopicLoading ? (
              <ActivityIndicator color={C.accent} style={{ marginTop: 28 }} />
            ) : exploreTopicPosts.length === 0 ? (
              <View style={styles.empty}>
                <Text style={[styles.emptyTitle, { color: C.text }]}>No posts yet</Text>
                <Text style={[styles.emptyText, { color: C.muted }]}>
                  Posts for “{activeTopic}” will appear here.
                </Text>
              </View>
            ) : (
              exploreTopicPosts.map(p => renderPost(p))
            )}
            <View style={{ height: 40 }} />
          </View>
        )}
      </View>
    );
  };


  const renderProfileCounts = (ownerId, counts) => (
    <View style={styles.countsRow}>
      <TouchableOpacity
        onPress={() => loadPeople(ownerId, 'Followers', screen)}
        style={styles.countButton}
      >
        <Text style={[styles.countNumber, { color: C.text }]}>
          {countLabel(counts.followers)}
        </Text>
        <Text style={[styles.countCaption, { color: C.muted }]}>Followers</Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => loadPeople(ownerId, 'Following', screen)}
        style={styles.countButton}
      >
        <Text style={[styles.countNumber, { color: C.text }]}>
          {countLabel(counts.following)}
        </Text>
        <Text style={[styles.countCaption, { color: C.muted }]}>Following</Text>
      </TouchableOpacity>
    </View>
  );

  const renderProfile = () => {
    const originalPosts = profileOwnPosts;
    const pureReposts = profileOwnReposts;
    const pinnedId = profile?.pinned_post_id;
    const sourceList =
      profileTab === 'Reposts' ? pureReposts :
      profileTab === 'VAYPE' ? [] :
      profileTab === 'Long Reads' ? [] :
      profileTab === 'Bookmarks' ? bookmarkedPosts :
      originalPosts;
    const pinnedPost = pinnedId && profileTab === 'Posts'
      ? sourceList.find(p => p.id === pinnedId) || sourceList.find(p => (p.repost_of_id || p.id) === pinnedId)
      : null;
    const profilePosts = pinnedPost
      ? [pinnedPost, ...sourceList.filter(p => p.id !== pinnedPost.id)]
      : sourceList;
    const ownCounts = { followers: profileCounts.followers, following: followingIds.length };
    const joinedLabel = profile?.created_at
      ? new Date(profile.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : null;
    const tabs = ['Posts', 'VAYPE', 'Reposts', 'Long Reads', 'Bookmarks'];

    return (
      <View>
        <View style={[styles.profileCover, { backgroundColor: '#25203F' }]}>
          {profile?.cover_url
            ? <Image
                key={profile.cover_url}
                source={{ uri: profile.cover_url }}
                style={styles.profileCoverImage}
                resizeMode="cover"
              />
            : <View style={styles.profileCoverOrbit} />}
        </View>

        <View style={styles.profileInfo}>
          <View style={styles.profileTop}>
            <Avatar
              name={profile?.display_name || 'VAYPE User'}
              size={96}
              C={C}
              uri={profile?.avatar_url}
            />
            <View style={styles.profileButtons}>
              <TouchableOpacity
                style={[styles.signOutButton, { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.border }]}
                onPress={signOut}
              >
                <Icon name="log-out-outline" size={16} color={C.text} C={C} />
                <Text style={[styles.signOutText, { color: C.text }]}>Sign out</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.settingsIconButton} onPress={openSettings}>
                <Icon name="settings-outline" size={19} color="#FFFFFF" C={C} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 12, gap: 0 }}>
            <Text style={[styles.profileName, { color: C.text, marginTop: 0 }]}>
              {profile?.display_name || 'VAYPE User'}
            </Text>
            <VerifiedBadge plan={mySubscriptionPlan} size={18} />
          </View>
          <Text style={[styles.handle, { color: C.muted, marginTop: 2 }]}>
            @{profile?.username || 'user'}
          </Text>

          {!!profile?.bio && (
            <Text style={[styles.profileBio, { color: C.text }]}>{profile.bio}</Text>
          )}

          <View style={styles.profileMetaBlock}>
            {!!profile?.work && (
              <View style={styles.profileMetaRow}>
                <Icon name="briefcase-outline" size={15} color={C.muted} C={C} />
                <Text style={[styles.profileMetaText, { color: C.muted }]}>{profile.work}</Text>
              </View>
            )}
            {(profile?.location && profile?.location_visible !== false) || profile?.website ? (
              <View style={[styles.profileLocationWebsiteRow, { flexWrap: 'wrap' }]}>
                {!!profile?.location && profile?.location_visible !== false && (
                  <TouchableOpacity
                    style={styles.profileMetaRow}
                    onPress={() => openDirections(profile.location)}
                    activeOpacity={0.75}
                  >
                    <Icon name="location-outline" size={15} color={C.muted} C={C} />
                    <Text style={[styles.profileMetaText, { color: C.muted }]} numberOfLines={1}>{profile.location}</Text>
                  </TouchableOpacity>
                )}
                {!!profile?.website && (
                  <TouchableOpacity
                    style={styles.profileMetaRow}
                    onPress={() => openProfileWebsite(profile.website)}
                  >
                    <Icon name="link-outline" size={15} color={X_BLUE} C={C} />
                    <Text style={[styles.profileMetaText, { color: X_BLUE }]} numberOfLines={1}>
                      {String(profile.website).replace(/^https?:\/\//i, '')}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : null}
            {!!joinedLabel && (
              <View style={styles.profileMetaRow}>
                <Icon name="calendar-outline" size={15} color={C.muted} C={C} />
                <Text style={[styles.profileMetaText, { color: C.muted }]}>Joined {joinedLabel}</Text>
              </View>
            )}
          </View>

          {renderProfileCounts(user?.id, ownCounts)}

          {!!profile?.location && profile?.location_visible !== false && (
            <TouchableOpacity
              style={[styles.profileMapPreview, { backgroundColor: C.input, borderColor: C.border }]}
              onPress={() => openGoogleMaps(profile.location)}
              activeOpacity={0.85}
            >
              <View style={styles.profileMapPattern}>
                <View style={[styles.profileMapRoad, styles.profileMapRoadOne]} />
                <View style={[styles.profileMapRoad, styles.profileMapRoadTwo]} />
                <View style={[styles.profileMapRoad, styles.profileMapRoadThree]} />
                <View style={styles.profileMapPin}>
                  <Icon name="location" size={20} color="#FFFFFF" C={C} />
                </View>
              </View>
              <View style={styles.profileMapDetails}>
                <Text style={[styles.profileMapTitle, { color: C.text }]}>Location</Text>
                <Text style={[styles.profileMapAddress, { color: C.muted }]} numberOfLines={2}>{profile.location}</Text>
                <Text style={[styles.profileMapOpen, { color: X_BLUE }]}>Open in Google Maps</Text>
              </View>
            </TouchableOpacity>
          )}

          <View style={styles.profileActionRow}>
            <TouchableOpacity
              style={[styles.profileActionBtn, { borderColor: C.border }]}
              onPress={shareProfile}
            >
              <Text style={[styles.profileActionBtnText, { color: C.text }]}>Share Profile</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.profileActionBtn, { borderColor: C.border }]}
              onPress={openEditProfile}
            >
              <Text style={[styles.profileActionBtnText, { color: C.text }]}>Edit Profile</Text>
            </TouchableOpacity>
          </View>

          {(profile?.location && profile?.location_visible !== false) || profile?.phone || profile?.contact_email ? (
            <View style={styles.profileActionRow}>
              {!!profile?.location && profile?.location_visible !== false && (
                <TouchableOpacity
                  style={[styles.profileActionBtn, { borderColor: C.border }]}
                  onPress={() => openDirections(profile.location)}
                >
                  <Text style={[styles.profileActionBtnText, { color: C.text }]}>Get directions</Text>
                </TouchableOpacity>
              )}
              {(profile?.phone || profile?.contact_email) && <TouchableOpacity
                style={[styles.profileActionBtn, { borderColor: C.border }]}
                onPress={openContact}
              >
                <Text style={[styles.profileActionBtnText, { color: C.text }]}>Contact</Text>
              </TouchableOpacity>}
            </View>
          ) : null}
        </View>


        <View style={[styles.profileTabs, { borderBottomColor: C.border }]}>
          {tabs.map(tab => (
            <TouchableOpacity
              key={tab}
              style={styles.profileTabButton}
              onPress={() => {
                setProfileTab(tab);
                if (tab === 'VAYPE' && user?.id) loadUserDailyHistory(user.id);
                if (tab === 'Posts' && user?.id) loadProfileTimeline('Posts');
                if (tab === 'Reposts' && user?.id) loadProfileTimeline('Reposts');
                if (tab === 'Long Reads' && user?.id) loadProfileArticles(user.id);
              }}
            >
              <Text
                style={[
                  styles.profileTabText,
                  { color: profileTab === tab ? C.text : C.muted, fontSize: 12 },
                ]}
                numberOfLines={1}
              >
                {tab}
              </Text>
              {profileTab === tab && (
                <View style={[styles.profileActiveLine, { backgroundColor: X_BLUE, width: 36 }]} />
              )}
            </TouchableOpacity>
          ))}
        </View>

        {profileTab === 'VAYPE' ? (
          <View style={{ paddingBottom: 40 }}>
            {userDailyHistory.length === 0 && !myTodayVaype ? (
              <View style={styles.empty}>
                <Text style={[styles.emptyTitle, { color: C.text }]}>No Daily VAYPEs yet</Text>
                <Text style={[styles.emptyText, { color: C.muted }]}>
                  Publish your first visual moment with the V button.
                </Text>
                <TouchableOpacity
                  style={{ marginTop: 16, backgroundColor: C.accent, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 20 }}
                  onPress={() => { setDailyVaypeMode('create'); setScreen('DailyVaype'); }}
                >
                  <Text style={{ color: '#fff', fontWeight: '800' }}>Create Daily VAYPE</Text>
                </TouchableOpacity>
              </View>
            ) : (
              (userDailyHistory.length ? userDailyHistory : (myTodayVaype ? [myTodayVaype] : [])).map(vaype => {
                const stats = dailyStatsMap[vaype.id] || { up: 0, down: 0, total: 0, upPct: 0, downPct: 0 };
                const isToday = myTodayVaype && myTodayVaype.id === vaype.id;
                return (
                  <View
                    key={vaype.id}
                    style={{
                      marginHorizontal: 12, marginTop: 12, borderRadius: 16, borderWidth: 1,
                      borderColor: C.border, backgroundColor: C.card, overflow: 'hidden',
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 12, gap: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                        <Avatar
                          name={profile?.display_name || 'User'}
                          size={36}
                          C={C}
                          uri={profile?.avatar_url}
                        />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
                            <Text style={{ color: C.text, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>
                              {profile?.display_name || 'VAYPE User'}
                            </Text>
                            <VerifiedBadge plan={mySubscriptionPlan} size={15} />
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
                            <Text style={{ color: C.accent, fontWeight: '700', fontSize: 11 }}>{vaype.category}</Text>
                            {isToday && (
                              <View style={{ backgroundColor: 'rgba(112,92,246,0.15)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                                <Text style={{ color: C.accent, fontSize: 9, fontWeight: '700' }}>TODAY</Text>
                              </View>
                            )}
                            <Text style={{ color: C.muted, fontSize: 11 }}>{vaype.daily_cycle || ''}</Text>
                          </View>
                        </View>
                      </View>
                      <TouchableOpacity
                        onPress={() => setDailyVaypeMenuItem(vaype)}
                        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                        style={{ padding: 6 }}
                      >
                        <Icon name="ellipsis-horizontal" size={22} color={C.muted} C={C} />
                      </TouchableOpacity>
                    </View>

                    {vaype.media_url ? (
                      vaype.media_type === 'video' ? (
                        <PostVideo
                          uri={vaype.media_url}
                          style={{ width: '100%', height: 220, marginTop: 10 }}
                          muted
                          autoPlay
                          contentFit="cover"
                        />
                      ) : (
                        <Image
                          source={{ uri: vaype.media_url }}
                          style={{ width: '100%', height: 220, marginTop: 10 }}
                          resizeMode="cover"
                        />
                      )
                    ) : null}

                    <View style={{ padding: 12 }}>
                      <Text style={{ color: C.text, fontSize: 14, lineHeight: 20 }}>{vaype.caption}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 12 }}>
                        <Text style={{ color: C.muted, fontSize: 13 }}>
                          <Text style={{ color: '#22C55E', fontWeight: '800' }}>{stats.upPct}%</Text> UP
                        </Text>
                        <Text style={{ color: C.muted, fontSize: 13 }}>
                          <Text style={{ color: '#EF4444', fontWeight: '800' }}>{stats.downPct}%</Text> DOWN
                        </Text>
                        <Text style={{ color: C.muted, fontSize: 13 }}>{stats.total} votes</Text>
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        ) : profileTab === 'Long Reads' ? (
          <View style={{ paddingBottom: 40 }}>
            {!profileArticles.length ? (
              <View style={styles.empty}>
                <Text style={[styles.emptyTitle, { color: C.text }]}>No Long Reads yet</Text>
                <Text style={[styles.emptyText, { color: C.muted }]}>
                  Articles you publish will appear here.
                </Text>
                <TouchableOpacity
                  style={{
                    marginTop: 16, backgroundColor: darkMode ? '#E7E9EA' : '#0F1419',
                    paddingHorizontal: 22, paddingVertical: 12, borderRadius: 22,
                  }}
                  onPress={openCreateArticle}
                >
                  <Text style={{ color: darkMode ? '#0F1419' : '#FFFFFF', fontWeight: '800' }}>
                    + Create Article
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              profileArticles.map(article => (
                <View
                  key={article.id}
                  style={{
                    paddingHorizontal: 16, paddingVertical: 16,
                    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
                  }}
                >
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => (
                      article.status === 'draft' ? openEditArticle(article) : openArticle(article)
                    )}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                      <Text style={{ color: C.text, fontWeight: '800', fontSize: 14, flex: 1 }} numberOfLines={1}>
                        {article.title}
                      </Text>
                      {article.status === 'draft' ? (
                        <View style={{
                          paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
                          backgroundColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
                        }}>
                          <Text style={{ color: C.muted, fontSize: 10, fontWeight: '800' }}>DRAFT</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19 }} numberOfLines={3}>
                      {article.excerpt || article.body}
                    </Text>
                    <Text style={{ color: C.muted, fontSize: 12, marginTop: 10 }}>
                      {article.readMinutes || estimateReadMinutes(article.body)} min read
                      {article.status === 'published' ? ` · ${article.likeCount || 0} likes` : ''}
                    </Text>
                  </TouchableOpacity>
                  {article.status === 'draft' ? (
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                      <TouchableOpacity
                        onPress={() => openEditArticle(article)}
                        style={{
                          flex: 1, height: 40, borderRadius: 999, borderWidth: 1, borderColor: C.border,
                          alignItems: 'center', justifyContent: 'center',
                        }}
                      >
                        <Text style={{ color: C.text, fontWeight: '800' }}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => publishDraftArticle(article)}
                        style={{
                          flex: 1, height: 40, borderRadius: 999, backgroundColor: darkMode ? '#E7E9EA' : '#0F1419',
                          alignItems: 'center', justifyContent: 'center',
                        }}
                      >
                        <Text style={{ color: darkMode ? '#0F1419' : '#FFFFFF', fontWeight: '800' }}>Publish</Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : profileTab === 'Bookmarks' && !bookmarkedPosts.length ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: C.text }]}>No bookmarks yet</Text>
            <Text style={[styles.emptyText, { color: C.muted }]}>
              Posts you bookmark will show up here.
            </Text>
          </View>
        ) : profilePostsLoading && !profilePosts.length ? (
          <ActivityIndicator style={{ marginTop: 35 }} color={C.accent} />
        ) : !profilePosts.length ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: C.text }]}>Nothing here yet</Text>
            <Text style={[styles.emptyText, { color: C.muted }]}>
              {profileTab === 'Reposts' ? 'Your reposts will appear here.' :
               'Your posts will appear here.'}
            </Text>
          </View>
        ) : (
          <>
            {profilePosts.map(p => (
              <View key={`prof-${p.id}`}>
                {profile?.pinned_post_id && (p.id === profile.pinned_post_id || p.repost_of_id === profile.pinned_post_id) && profileTab === 'Posts' && (
                  <View style={styles.pinnedBanner}>
                    <Icon name="pin" size={12} color={C.muted} C={C} />
                    <Text style={[styles.pinnedBannerText, { color: C.muted }]}>Pinned</Text>
                  </View>
                )}
                {renderPost(p)}
              </View>
            ))}
            {(profileTab === 'Posts' || profileTab === 'Reposts') && (
              profilePostsLoadingMore ? (
                <ActivityIndicator style={{ marginVertical: 18 }} color={C.accent} />
              ) : ((profileTab === 'Posts' && profilePostsHasMore) || (profileTab === 'Reposts' && profileRepostsHasMore)) ? (
                <TouchableOpacity
                  onPress={() => loadProfileTimeline(profileTab, { append: true })}
                  style={{ paddingVertical: 16, alignItems: 'center' }}
                >
                  <Text style={{ color: C.accent, fontWeight: '700', fontSize: 13 }}>Load more</Text>
                </TouchableOpacity>
              ) : (
                <Text style={{ color: C.muted, textAlign: 'center', paddingVertical: 14, fontSize: 12 }}>
                  You're all caught up
                </Text>
              )
            )}
          </>
        )}
      </View>
    );
  };


  const renderPublicProfile = () => {
    const p = viewedProfile || {};

    return (
      <View>
        <TouchableOpacity
          style={[styles.backButton, { borderBottomColor: C.border }]}
          onPress={() => setScreen('Home')}
        >
          <Icon name="arrow-back" size={21} color={C.text} C={C} />
          <Text style={[styles.backText, { color: C.text }]}>Back</Text>
        </TouchableOpacity>

        <View style={[styles.profileCover, { backgroundColor: '#25203F' }]}>
          {p.cover_url
            ? <Image
                source={{ uri: p.cover_url }}
                style={styles.profileCoverImage}
                resizeMode="cover"
              />
            : <View style={styles.profileCoverOrbit} />}
        </View>

        <View style={styles.profileInfo}>
          <View style={styles.profileTop}>
            <Avatar name={p.display_name || 'VAYPE User'} size={96} C={C} uri={p.avatar_url} />
            <View style={[styles.profileButtons, { marginTop: 49 }]}>
              {blockedIds.includes(viewedUserId) || mutedIds.includes(viewedUserId) ? (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {blockedIds.includes(viewedUserId) && (
                    <TouchableOpacity
                      style={[styles.messageProfileButton, { borderColor: '#F4212E' }]}
                      onPress={() => unblockUser(viewedUserId)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.messageProfileButtonText, { color: '#F4212E' }]}>
                        Unblock
                      </Text>
                    </TouchableOpacity>
                  )}
                  {mutedIds.includes(viewedUserId) && (
                    <TouchableOpacity
                      style={[styles.messageProfileButton, { borderColor: C.muted }]}
                      onPress={() => unmuteUser(viewedUserId)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.messageProfileButtonText, { color: C.text }]}>
                        Unmute
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.messageProfileButton, { borderColor: C.accent }]}
                    onPress={() => openChatWithUser(viewedUserId, p)}
                    activeOpacity={0.8}
                  >
                    <Icon name="chatbubble-ellipses-outline" size={16} color={C.accent} C={C} />
                    <Text style={[styles.messageProfileButtonText, { color: C.accent }]}>
                      Message
                    </Text>
                  </TouchableOpacity>
                  {renderFollowButton(viewedUserId)}
                </>
              )}
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 12, gap: 0 }}>
            <Text style={[styles.profileName, { color: C.text, marginTop: 0 }]}>
              {p.display_name || 'VAYPE User'}
            </Text>
            <VerifiedBadge plan={p.subscription_plan || viewedProfile?.subscription_plan} size={18} />
          </View>
          <Text style={[styles.handle, { color: C.muted }]}>@{p.username || 'user'}</Text>
          {!!p.bio && <Text style={[styles.profileBio, { color: C.text }]}>{p.bio}</Text>}
          {(p.location && p.location_visible !== false) || p.website ? (
            <View style={[styles.profileLocationWebsiteRow, { flexWrap: 'wrap', marginTop: 10 }]}>
              {!!p.location && p.location_visible !== false && (
                <TouchableOpacity style={styles.profileMetaRow} onPress={() => openDirections(p.location)}>
                  <Icon name="location-outline" size={15} color={C.muted} C={C} />
                  <Text style={[styles.profileMetaText, { color: C.muted }]} numberOfLines={1}>{p.location}</Text>
                </TouchableOpacity>
              )}
              {!!p.website && (
                <TouchableOpacity style={styles.profileMetaRow} onPress={() => openProfileWebsite(p.website)}>
                  <Icon name="link-outline" size={15} color={X_BLUE} C={C} />
                  <Text style={[styles.profileMetaText, { color: X_BLUE }]} numberOfLines={1}>{String(p.website).replace(/^https?:\/\//i, '')}</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : null}
          {!!p.location && p.location_visible !== false && (
            <TouchableOpacity style={[styles.profileMapPreview, { backgroundColor: C.input, borderColor: C.border }]}
              onPress={() => openGoogleMaps(p.location)} activeOpacity={0.85}>
              <View style={styles.profileMapPattern}>
                <View style={[styles.profileMapRoad, styles.profileMapRoadOne]} />
                <View style={[styles.profileMapRoad, styles.profileMapRoadTwo]} />
                <View style={[styles.profileMapRoad, styles.profileMapRoadThree]} />
                <View style={styles.profileMapPin}><Icon name="location" size={20} color="#FFFFFF" C={C} /></View>
              </View>
              <View style={styles.profileMapDetails}>
                <Text style={[styles.profileMapTitle, { color: C.text }]}>Location</Text>
                <Text style={[styles.profileMapAddress, { color: C.muted }]} numberOfLines={2}>{p.location}</Text>
                <Text style={[styles.profileMapOpen, { color: X_BLUE }]}>Open in Google Maps</Text>
              </View>
            </TouchableOpacity>
          )}
          {renderProfileCounts(viewedUserId, profileCounts)}
        </View>


              <View style={[styles.profileTabs, { borderBottomColor: C.border }]}>
          <View style={styles.profileTabButton}>
            <Text style={[styles.profileTabText, { color: C.text }]}>Posts</Text>
            <View style={[styles.profileActiveLine, { backgroundColor: C.accent }]} />
          </View>
        </View>

        {publicProfileLoading ? (
          <ActivityIndicator style={{ marginTop: 35 }} color={C.accent} />
        ) : publicPosts.length ? publicPosts.map(renderPost) : (
          <View style={styles.empty}>
            <Text style={[styles.emptyTitle, { color: C.text }]}>No posts yet</Text>
            <Text style={[styles.emptyText, { color: C.muted }]}>
              This user hasn't published any posts.
            </Text>
          </View>
        )}
      </View>
    );
  };

  const renderPeople = () => (
    <View>
      <TouchableOpacity
        style={[styles.backButton, { borderBottomColor: C.border }]}
        onPress={() => setScreen(peopleReturnScreen)}
      >
        <Icon name="arrow-back" size={21} color={C.text} C={C} />
        <Text style={[styles.backText, { color: C.text }]}>{peopleTitle}</Text>
      </TouchableOpacity>

      {peopleLoading ? (
        <ActivityIndicator style={{ marginTop: 35 }} color={C.accent} />
      ) : people.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="people-outline" size={32} color={C.muted} C={C} />
          <Text style={[styles.emptyTitle, { color: C.text }]}>
            No {peopleTitle.toLowerCase()} yet
          </Text>
        </View>
      ) : people.map(person => (
        <View key={person.id} style={[styles.personRow, { borderBottomColor: C.border }]}>
          <TouchableOpacity
            style={styles.personIdentity}
            onPress={() => openUserProfile(person.id)}
          >
            <Avatar name={person.display_name} C={C} uri={person.avatar_url} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
                <Text style={[styles.displayName, { color: C.text }]}>
                  {person.display_name || 'VAYPE User'}
                </Text>
                <VerifiedBadge plan={person.subscription_plan} size={14} />
              </View>
              <Text style={[styles.handle, { color: C.muted }]}>
                @{person.username || 'user'}
              </Text>
            </View>
          </TouchableOpacity>
          {renderFollowButton(person.id)}
        </View>
      ))}
    </View>
  );

  const renderNotifications = () => (
    <View>
      <View style={[styles.notificationHeader, { borderBottomColor: C.border }]}>
        <Text style={[styles.pageTitle, { color: C.text, marginBottom: 0 }]}>
          Notifications
        </Text>
        {unreadNotifications > 0 && (
          <TouchableOpacity onPress={markAllNotificationsRead}>
            <Text style={[styles.fullDiscussionText, { color: C.accent }]}>
              Mark all read
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {notificationsLoading ? (
        <ActivityIndicator style={{ marginTop: 35 }} color={C.accent} />
      ) : notifications.length === 0 ? (
        <View style={styles.empty}>
          <Icon name="notifications-outline" size={32} color={C.muted} C={C} />
          <Text style={[styles.emptyTitle, { color: C.text }]}>You're all caught up</Text>
          <Text style={[styles.emptyText, { color: C.muted }]}>
            New likes, comments, reposts, and followers will appear here.
          </Text>
        </View>
      ) : notifications.map(item => (
        <TouchableOpacity
          key={item.id}
          activeOpacity={0.75}
          onPress={() => openNotification(item)}
          style={[
            styles.notificationRow,
            {
              borderBottomColor: C.border,
              backgroundColor: item.is_read ? 'transparent' : C.surface,
            },
          ]}
        >
          <Avatar name={item.actor?.display_name} C={C} uri={item.actor?.avatar_url} />
          <View style={styles.notificationBody}>
            <Text style={[styles.notificationText, { color: C.text }]}>
              <Text style={{ fontWeight: '800' }}>
                {item.actor?.display_name || 'VAYPE User'}
              </Text>
              {' '}{item.message || 'interacted with you'}
            </Text>
            <Text style={[styles.timestamp, { color: C.muted }]}>
              {timeAgo(item.created_at)}
            </Text>
          </View>
          {!item.is_read && (
            <View style={[styles.unreadDot, { backgroundColor: C.accent }]} />
          )}
        </TouchableOpacity>
      ))}
    </View>
  );

  const renderMessages = () => {
    const filtered = conversations.filter(item => {
      const name = item.otherUser?.display_name || '';
      const username = item.otherUser?.username || '';
      const latest = item.latestMessage?.content || '';
      const query = searchText.trim().toLowerCase();
      return !query || name.toLowerCase().includes(query) ||
        username.toLowerCase().includes(query) || latest.toLowerCase().includes(query);
    });

    return (
      <View style={styles.messagesPage}>
        <View style={[styles.messagesHeader, { borderBottomColor: C.border }]}>
          <View>
            <Text style={[styles.messagesTitle, { color: C.text }]}>Messages</Text>
            <Text style={[styles.messagesSubtitle, { color: C.muted }]}>
              Your private conversations
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.newMessageIcon, { backgroundColor: C.accent }]}
            activeOpacity={0.8}
            onPress={() => {
              setSearchText('');
              setScreen('Explore');
            }}
          >
            <Icon name="create-outline" size={21} color="#FFFFFF" C={C} />
          </TouchableOpacity>
        </View>

        <View style={[styles.messageSearch, { backgroundColor: C.input }]}>
          <Icon name="search-outline" size={19} color={C.muted} C={C} />
          <TextInput
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search messages"
            placeholderTextColor={C.muted}
            style={[styles.messageSearchInput, { color: C.text }]}
          />
        </View>

        {messagesLoading && conversations.length === 0 ? (
          <ActivityIndicator style={{ marginTop: 35 }} color={C.accent} />
        ) : filtered.length === 0 ? (
          <View style={styles.messagesEmpty}>
            <View style={[styles.messagesEmptyIcon, { backgroundColor: C.surface }]}>
              <Icon name="mail-outline" size={35} color={C.accent} C={C} />
            </View>
            <Text style={[styles.messagesEmptyTitle, { color: C.text }]}>
              {searchText.trim() ? 'No matching conversations' : 'Your messages'}
            </Text>
            <Text style={[styles.messagesEmptyText, { color: C.muted }]}>
              {searchText.trim()
                ? 'Try another name or keyword.'
                : 'Open someone’s profile and tap Message to start a private conversation.'}
            </Text>
            <TouchableOpacity
              style={[styles.startMessageButton, { backgroundColor: C.accent }]}
              activeOpacity={0.8}
              onPress={() => setScreen('Explore')}
            >
              <Text style={styles.startMessageButtonText}>Find people</Text>
            </TouchableOpacity>
          </View>
        ) : (
          filtered.map(item => (
            <TouchableOpacity
              key={item.id}
              style={[styles.conversationRow, { borderBottomColor: C.border }]}
              activeOpacity={0.75}
              onPress={() => {
                // Must use openChatWithUser so messages are marked read + footer badge clears
                openChatWithUser(item.id, item.otherUser);
              }}
            >
              <Avatar
                name={item.otherUser?.display_name || 'VAYPE User'}
                size={52}
                C={C}
                uri={item.otherUser?.avatar_url}
              />
              <View style={styles.conversationBody}>
                <View style={styles.conversationTop}>
                  <Text style={[styles.conversationName, { color: C.text }]} numberOfLines={1}>
                    {item.otherUser?.display_name || 'VAYPE User'}
                  </Text>
                  <Text style={[styles.conversationTime, { color: C.muted }]}>
                    {timeAgo(item.latestMessage?.created_at || item.last_message_at)}
                  </Text>
                </View>
                <Text style={[styles.conversationPreview, { color: C.muted }]} numberOfLines={1}>
                  {item.latestMessage
                    ? `${item.latestMessage.sender_id === user?.id ? 'You: ' : ''}${item.latestMessage.content}`
                    : 'Start a conversation'}
                </Text>
              </View>
            </TouchableOpacity>
          ))
        )}
      </View>
    );
  };

  const renderChat = () => {
    const other = activeConversation?.otherUser || {};
    const bubbleBg = darkMode ? '#000000' : '#FFFFFF';
    const bubbleText = darkMode ? '#F5F5FA' : '#171923';
    const bubbleBorder = darkMode ? '#222735' : '#E8E9EF';

    return (
      <View style={[styles.chatPage, { backgroundColor: C.bg }]}>
        {/* Chat header fixed at top */}
        <View style={[styles.chatHeader, { borderBottomColor: C.border, backgroundColor: C.bg }]}>
          <TouchableOpacity
            style={styles.chatBackButton}
            onPress={() => {
              setScreen('Messages');
              loadConversations();
            }}
          >
            <Icon name="arrow-back" size={22} color={C.text} C={C} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.chatHeaderIdentity}
            onPress={() => openUserProfile(activeConversation?.id)}
            activeOpacity={0.8}
          >
            <Avatar
              name={other.display_name || 'VAYPE User'}
              size={38}
              C={C}
              uri={other.avatar_url}
            />
            <View style={styles.chatHeaderText}>
              <Text style={[styles.chatHeaderName, { color: C.text }]} numberOfLines={1}>
                {other.display_name || 'VAYPE User'}
              </Text>
              <Text style={[styles.chatHeaderHandle, { color: C.muted }]} numberOfLines={1}>
                @{other.username || 'user'}
              </Text>
            </View>
          </TouchableOpacity>
          <View style={{ width: 12 }} />
        </View>

        {/* Messages area */}
        {messagesLoading && chatMessages.length === 0 ? (
          <View style={styles.chatLoading}>
            <ActivityIndicator color={C.accent} />
          </View>
        ) : chatMessages.length === 0 ? (
          <View style={styles.chatEmpty}>
            <Text style={[styles.chatEmptyTitle, { color: C.text }]}>Start the conversation</Text>
            <Text style={[styles.chatEmptyText, { color: C.muted }]}>
              Send a private message to {other.display_name || 'this user'}.
            </Text>
          </View>
        ) : (
          <ScrollView
            ref={chatScrollRef}
            style={styles.chatMessagesScroll}
            contentContainerStyle={styles.chatMessageList}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => scrollChatToEnd(false)}
          >
            {chatMessages.map(item => {
              const mine = item.sender_id === user?.id;
              return (
                <View
                  key={item.id}
                  style={[
                    styles.chatBubble,
                    mine ? styles.chatBubbleMine : styles.chatBubbleOther,
                    {
                      backgroundColor: mine ? X_BLUE : bubbleBg,
                      borderWidth: mine ? 0 : 1,
                      borderColor: bubbleBorder,
                    },
                  ]}
                >
                  <Text style={[
                    styles.chatBubbleText,
                    { color: mine ? '#FFFFFF' : bubbleText },
                  ]}>
                    {item.content}
                  </Text>
                  <Text style={[
                    styles.chatBubbleTime,
                    { color: mine ? 'rgba(255,255,255,0.75)' : C.muted },
                  ]}>
                    {timeAgo(item.created_at)}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        )}

        {/* Composer fixed at bottom — sit above mobile browser chrome */}
        <View style={[
          styles.chatComposer,
          {
            borderTopColor: C.border,
            backgroundColor: C.bg,
            // Keep input above Safari / Chrome bottom bar on web
            paddingBottom: 10 + WEB_BROWSER_CHROME,
          },
        ]}>
          <TextInput
            value={messageText}
            onChangeText={setMessageText}
            placeholder="Start a message..."
            placeholderTextColor={C.muted}
            multiline={false}
            maxLength={2000}
            returnKeyType="send"
            enablesReturnKeyAutomatically
            blurOnSubmit={true}
            onSubmitEditing={() => {
              if (messageText.trim() && !sendingMessage) {
                sendPrivateMessage();
              }
            }}
            style={[
              styles.chatInput,
              {
                color: C.text,
                backgroundColor: darkMode ? '#000000' : '#FFFFFF',
                borderColor: darkMode ? '#333333' : '#D8D8D8',
              },
            ]}
          />
          <TouchableOpacity
            onPress={sendPrivateMessage}
            disabled={!messageText.trim() || sendingMessage}
            style={[
              styles.chatSendButton,
              { backgroundColor: messageText.trim() ? X_BLUE : C.border },
            ]}
          >
            {sendingMessage
              ? <ActivityIndicator size="small" color="#FFFFFF" />
              : <Icon name="send" size={19} color="#FFFFFF" C={C} />}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderArticleCard = (article) => {
    const authorName = article.author?.display_name || 'VAYPE User';
    const when = timeAgo(article.reposted_at || article.created_at);
    return (
      <TouchableOpacity
        key={String(article.id)}
        activeOpacity={0.88}
        onPress={() => openArticle(article)}
        style={{
          paddingHorizontal: 16, paddingTop: 18, paddingBottom: 16,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
          backgroundColor: '#FFFFFF',
        }}
      >
        {article.reposted ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
            <Icon name="repeat-outline" size={14} color={X_BLUE} C={C} />
            <Text style={{ color: X_BLUE, fontSize: 12, fontWeight: '700' }}>You reposted</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <Avatar name={authorName} size={34} C={{ ...C, border: '#E5E7EB' }} uri={article.author?.avatar_url} />
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0 }}>
            <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 14 }} numberOfLines={1}>
              {authorName}
            </Text>
            <VerifiedBadge plan={article.author?.subscription_plan} size={14} />
            <Text style={{ color: '#8B98A5', fontSize: 13, marginLeft: 4 }}>· {when}</Text>
          </View>
        </View>
        <Text style={{
          color: '#0F1419', fontSize: 20, fontWeight: '800', letterSpacing: -0.3, lineHeight: 26, marginBottom: 12,
        }}>
          {article.title}
        </Text>
        {article.cover_url ? (
          <Image
            source={{ uri: article.cover_url }}
            style={{ width: '100%', height: 180, borderRadius: 14, backgroundColor: '#E7E9EA', marginBottom: 12 }}
            resizeMode="cover"
          />
        ) : (
          <View style={{
            width: '100%', height: 160, borderRadius: 14, backgroundColor: '#EEF0F3',
            alignItems: 'center', justifyContent: 'center', marginBottom: 12,
          }}>
            <Icon name="image-outline" size={28} color="#A0A8B3" C={C} />
            <Text style={{ color: '#A0A8B3', marginTop: 6, fontSize: 13 }}>Article cover</Text>
          </View>
        )}
        <Text style={{ color: '#536471', fontSize: 15, lineHeight: 22 }} numberOfLines={3}>
          {article.excerpt || article.body}
        </Text>
        <View style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14,
        }}>
          <Text style={{ color: '#8B98A5', fontSize: 13 }}>
            {article.readMinutes || estimateReadMinutes(article.body)} min read
          </Text>
          <Text style={{ color: '#0F1419', fontSize: 13, fontWeight: '700' }}>Read article →</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderLongReads = () => {
    const tabs = ['For You', 'Following', 'Popular', 'Bookmarks'];
    // Always merge reposts into what For You shows (never rely only on async state)
    const displayArticles = longReadsTab === 'For You'
      ? mergeRepostsIntoList(longReadsArticles)
      : longReadsArticles;
    return (
      <View style={{ flex: 1, backgroundColor: '#FFFFFF', minHeight: '100%', paddingBottom: 48 }}>
        {/* Header */}
        <View style={{
          height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
          backgroundColor: '#FFFFFF',
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <TouchableOpacity onPress={() => setScreen('Home')} hitSlop={10} style={{ padding: 4 }}>
              <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
            </TouchableOpacity>
            <Text style={{ color: '#0F1419', fontSize: 22, fontWeight: '800', letterSpacing: -0.4 }}>
              Long Reads
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
            <TouchableOpacity onPress={openDrafts} style={{ alignItems: 'center' }}>
              <Icon name="document-text-outline" size={20} color="#0F1419" C={C} />
              <Text style={{ color: '#0F1419', fontSize: 11, marginTop: 2, fontWeight: '600' }}>Drafts</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={openCreateArticle} style={{ alignItems: 'center' }}>
              <Icon name="paper-plane-outline" size={20} color="#0F1419" C={C} />
              <Text style={{ color: '#0F1419', fontSize: 11, marginTop: 2, fontWeight: '600' }}>Publish</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Create card */}
        <View style={{
          marginHorizontal: 16, marginTop: 16, marginBottom: 8, borderRadius: 16,
          borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)', backgroundColor: '#FFFFFF', padding: 18,
        }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <Icon name="create-outline" size={20} color="#0F1419" C={C} />
            <Text style={{ color: '#0F1419', fontSize: 17, fontWeight: '800' }}>Create Article</Text>
          </View>
          <Text style={{ color: '#536471', fontSize: 14, lineHeight: 20, marginBottom: 14 }}>
            Write and share your stories, knowledge and ideas with the VAYPE community.
          </Text>
          <TouchableOpacity
            onPress={openCreateArticle}
            activeOpacity={0.88}
            style={{
              height: 46, borderRadius: 999, backgroundColor: '#E7E9EA',
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#0F1419', fontSize: 15, fontWeight: '800' }}>+ Create Article</Text>
          </TouchableOpacity>
        </View>

        <Text style={{
          color: '#0F1419', fontSize: 20, fontWeight: '800', paddingHorizontal: 16, marginTop: 18, marginBottom: 12,
        }}>
          Discover articles
        </Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 10, paddingBottom: 12 }}
        >
          {tabs.map(tab => {
            const on = longReadsTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => {
                  setLongReadsTab(tab);
                  loadLongReads(tab);
                }}
                style={{
                  paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
                  backgroundColor: on ? '#0F1419' : 'transparent',
                }}
              >
                <Text style={{
                  color: on ? '#FFFFFF' : '#536471',
                  fontWeight: '700', fontSize: 14,
                }}>{tab}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.08)' }} />

        {longReadsLoading && !displayArticles.length ? (
          <ActivityIndicator style={{ marginTop: 40 }} color="#0F1419" />
        ) : !displayArticles.length ? (
          <View style={{ padding: 32, alignItems: 'center' }}>
            <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 17 }}>No articles yet</Text>
            <Text style={{ color: '#536471', textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
              Be the first to publish a Long Read for this section.
            </Text>
          </View>
        ) : (
          <>
            {displayArticles.map(renderArticleCard)}
            {longReadsLoadingMore ? (
              <ActivityIndicator style={{ marginVertical: 20 }} color="#0F1419" />
            ) : longReadsHasMore ? (
              <TouchableOpacity
                onPress={() => loadLongReads(longReadsTab, { append: true })}
                style={{ paddingVertical: 18, alignItems: 'center' }}
              >
                <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 14 }}>Load more</Text>
              </TouchableOpacity>
            ) : (
              <Text style={{
                color: '#8B98A5', textAlign: 'center', paddingVertical: 20, fontSize: 13, fontWeight: '600',
              }}>
                {longReadsCaughtUp ? "You're all caught up" : 'End of articles'}
              </Text>
            )}
          </>
        )}
      </View>
    );
  };

  const renderArticleDrafts = () => (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF', minHeight: '100%', paddingBottom: 48 }}>
      <View style={{
        height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
        backgroundColor: '#FFFFFF',
      }}>
        <TouchableOpacity onPress={() => setScreen('LongReads')} hitSlop={10} style={{ padding: 4 }}>
          <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
        </TouchableOpacity>
        <Text style={{ color: '#0F1419', fontSize: 17, fontWeight: '800' }}>Drafts</Text>
        <TouchableOpacity onPress={openCreateArticle} hitSlop={10} style={{ padding: 4 }}>
          <Icon name="add" size={24} color="#0F1419" C={C} />
        </TouchableOpacity>
      </View>

      {!articleDrafts.length ? (
        <View style={{ padding: 40, alignItems: 'center' }}>
          <Icon name="document-text-outline" size={40} color="#A0A8B3" C={C} />
          <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 18, marginTop: 14 }}>No drafts yet</Text>
          <Text style={{ color: '#536471', textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
            Save an article as a draft and it will appear here so you can edit or publish later.
          </Text>
          <TouchableOpacity
            onPress={openCreateArticle}
            style={{
              marginTop: 20, backgroundColor: '#0F1419', paddingHorizontal: 22, paddingVertical: 12, borderRadius: 22,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>+ Create Article</Text>
          </TouchableOpacity>
        </View>
      ) : (
        articleDrafts.map(draft => (
          <View
            key={draft.id}
            style={{
              paddingHorizontal: 16, paddingVertical: 16,
              borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <View style={{
                paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
                backgroundColor: 'rgba(0,0,0,0.06)',
              }}>
                <Text style={{ color: '#536471', fontSize: 10, fontWeight: '800' }}>DRAFT</Text>
              </View>
              <Text style={{ color: '#8B98A5', fontSize: 12 }}>
                {timeAgo(draft.updated_at || draft.created_at)}
              </Text>
            </View>
            <Text style={{ color: '#0F1419', fontSize: 18, fontWeight: '800', marginBottom: 6 }} numberOfLines={2}>
              {draft.title || 'Untitled'}
            </Text>
            <Text style={{ color: '#536471', fontSize: 14, lineHeight: 20 }} numberOfLines={3}>
              {draft.excerpt || draft.body}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity
                onPress={() => openEditArticle(draft)}
                style={{
                  flex: 1, height: 42, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)',
                  alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
                }}
              >
                <Text style={{ color: '#0F1419', fontWeight: '800' }}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => publishDraftArticle(draft)}
                disabled={articlePublishing}
                style={{
                  flex: 1, height: 42, borderRadius: 999,
                  alignItems: 'center', justifyContent: 'center', backgroundColor: '#0F1419',
                  opacity: articlePublishing ? 0.6 : 1,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Publish</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))
      )}
    </View>
  );

  const renderCreateArticle = () => (
    <View style={{ flex: 1, backgroundColor: '#FFFFFF', minHeight: '100%', paddingBottom: 48 }}>
      <View style={{
        height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
      }}>
        <TouchableOpacity
          onPress={() => setScreen(editingArticleId ? 'ArticleDrafts' : 'LongReads')}
          hitSlop={10}
          style={{ padding: 4 }}
        >
          <Icon name="close" size={22} color="#0F1419" C={C} />
        </TouchableOpacity>
        <Text style={{ color: '#0F1419', fontSize: 16, fontWeight: '800' }}>
          {editingArticleId ? 'Edit draft' : 'New article'}
        </Text>
        <View style={{ width: 28 }} />
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
        <Text style={{ color: '#536471', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>TITLE</Text>
        <TextInput
          value={articleComposeTitle}
          onChangeText={setArticleComposeTitle}
          placeholder="Article title"
          placeholderTextColor="#8B98A5"
          style={{
            minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
            paddingHorizontal: 14, fontSize: 17, fontWeight: '700', color: '#0F1419', marginBottom: 14,
            backgroundColor: '#F7F9F9',
          }}
        />
        <Text style={{ color: '#536471', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>EXCERPT</Text>
        <TextInput
          value={articleComposeExcerpt}
          onChangeText={setArticleComposeExcerpt}
          placeholder="Short summary shown in feeds"
          placeholderTextColor="#8B98A5"
          style={{
            minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
            paddingHorizontal: 14, fontSize: 15, color: '#0F1419', marginBottom: 14,
            backgroundColor: '#F7F9F9',
          }}
        />
        <Text style={{ color: '#536471', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>BODY</Text>
        <TextInput
          value={articleComposeBody}
          onChangeText={setArticleComposeBody}
          placeholder="Write your Long Read..."
          placeholderTextColor="#8B98A5"
          multiline
          textAlignVertical="top"
          style={{
            minHeight: 220, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
            paddingHorizontal: 14, paddingTop: 12, fontSize: 16, lineHeight: 24, color: '#0F1419',
            marginBottom: 14, backgroundColor: '#F7F9F9',
          }}
        />

        <TouchableOpacity
          onPress={pickArticleCover}
          style={{
            height: 48, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
            alignItems: 'center', justifyContent: 'center', marginBottom: 12, backgroundColor: '#F7F9F9',
          }}
        >
          <Text style={{ color: '#0F1419', fontWeight: '700' }}>
            {articleComposeCover ? 'Change cover image' : 'Add cover image'}
          </Text>
        </TouchableOpacity>
        {articleComposeCover?.uri ? (
          <Image
            source={{ uri: articleComposeCover.uri }}
            style={{ width: '100%', height: 160, borderRadius: 12, marginBottom: 16 }}
            resizeMode="cover"
          />
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <TouchableOpacity
            disabled={articlePublishing}
            onPress={() => saveArticle('draft')}
            style={{
              flex: 1, height: 48, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)',
              alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
              opacity: articlePublishing ? 0.6 : 1,
            }}
          >
            <Text style={{ color: '#0F1419', fontWeight: '800' }}>Save draft</Text>
          </TouchableOpacity>
          <TouchableOpacity
            disabled={articlePublishing}
            onPress={() => saveArticle('published')}
            style={{
              flex: 1, height: 48, borderRadius: 999,
              alignItems: 'center', justifyContent: 'center', backgroundColor: '#0F1419',
              opacity: articlePublishing ? 0.6 : 1,
            }}
          >
            {articlePublishing ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Publish</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  const renderArticleReader = () => {
    const a = selectedArticle;
    if (!a) {
      return (
        <View style={{ padding: 40, backgroundColor: '#FFFFFF' }}>
          <Text style={{ color: '#0F1419' }}>Article not found.</Text>
          <TouchableOpacity onPress={() => setScreen('LongReads')} style={{ marginTop: 16 }}>
            <Text style={{ color: X_BLUE, fontWeight: '700' }}>Back to Long Reads</Text>
          </TouchableOpacity>
        </View>
      );
    }
    const authorName = a.author?.display_name || 'VAYPE User';
    return (
      <View style={{ flex: 1, backgroundColor: '#FFFFFF', minHeight: '100%', paddingBottom: 50 }}>
        <View style={{
          height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
          backgroundColor: '#FFFFFF',
        }}>
          <TouchableOpacity onPress={() => setScreen('LongReads')} hitSlop={10} style={{
            width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
            backgroundColor: 'rgba(0,0,0,0.05)',
          }}>
            <Icon name="close" size={20} color="#0F1419" C={C} />
          </TouchableOpacity>
          <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 15 }}>Long Read</Text>
          <TouchableOpacity onPress={() => shareArticle(a)} hitSlop={10} style={{ padding: 6 }}>
            <Icon name="share-outline" size={20} color="#0F1419" C={C} />
          </TouchableOpacity>
        </View>

        <View style={{ paddingHorizontal: 18, paddingTop: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <Avatar name={authorName} size={40} C={{ ...C, border: '#E5E7EB' }} uri={a.author?.avatar_url} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 15 }}>{authorName}</Text>
                <VerifiedBadge plan={a.author?.subscription_plan} size={15} />
              </View>
              <Text style={{ color: '#8B98A5', fontSize: 13 }}>
                @{a.author?.username || 'user'} · {timeAgo(a.created_at)} · {a.readMinutes || estimateReadMinutes(a.body)} min
              </Text>
            </View>
          </View>

          <Text style={{
            color: '#0F1419', fontSize: 28, fontWeight: '900', letterSpacing: -0.6, lineHeight: 34, marginBottom: 16,
          }}>
            {a.title}
          </Text>

          {a.cover_url ? (
            <Image
              source={{ uri: a.cover_url }}
              style={{ width: '100%', height: 210, borderRadius: 16, marginBottom: 18, backgroundColor: '#EEF0F3' }}
              resizeMode="cover"
            />
          ) : null}

          <Text style={{ color: '#0F1419', fontSize: 17, lineHeight: 28, marginBottom: 22 }}>
            {a.body}
          </Text>

          {/* Engagement bar */}
          <View style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
            paddingVertical: 12, borderTopWidth: 1, borderBottomWidth: 1,
            borderColor: 'rgba(0,0,0,0.08)', marginBottom: 18,
          }}>
            <TouchableOpacity onPress={() => toggleArticleLike(a)} style={{ alignItems: 'center', gap: 4 }}>
              <Icon
                name={a.liked ? 'heart' : 'heart-outline'}
                size={22}
                color={a.liked ? '#F91880' : '#536471'}
                C={C}
              />
              <Text style={{ color: a.liked ? '#F91880' : '#536471', fontSize: 12 }}>{a.likeCount || 0}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ alignItems: 'center', gap: 4 }}>
              <Icon name="chatbubble-outline" size={20} color="#536471" C={C} />
              <Text style={{ color: '#536471', fontSize: 12 }}>{articleComments.length || a.commentCount || 0}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => repostArticle(a)}
              style={{ alignItems: 'center', gap: 4 }}
            >
              <Icon name="repeat-outline" size={22} color={a.reposted ? X_BLUE : '#536471'} C={C} />
              <Text style={{ color: a.reposted ? X_BLUE : '#536471', fontSize: 12 }}>
                {a.reposted ? 'Reposted' : 'Repost'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => toggleArticleBookmark(a)} style={{ alignItems: 'center', gap: 4 }}>
              <Icon
                name={a.bookmarked ? 'bookmark' : 'bookmark-outline'}
                size={22}
                color={a.bookmarked ? '#1D9BF0' : '#536471'}
                C={C}
              />
              <Text style={{ color: a.bookmarked ? '#1D9BF0' : '#536471', fontSize: 12 }}>
                {a.bookmarked ? 'Saved' : 'Save'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => shareArticle(a)} style={{ alignItems: 'center', gap: 4 }}>
              <Icon name="share-outline" size={22} color="#536471" C={C} />
              <Text style={{ color: '#536471', fontSize: 12 }}>Share</Text>
            </TouchableOpacity>
          </View>

          <Text style={{ color: '#0F1419', fontSize: 17, fontWeight: '800', marginBottom: 12 }}>Comments</Text>
          {articleComments.map(c => (
            <View key={c.id} style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
              <Avatar name={c.author?.display_name} size={32} C={{ ...C, border: '#E5E7EB' }} uri={c.author?.avatar_url} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: '#0F1419', fontWeight: '700', fontSize: 13 }}>
                  {c.author?.display_name || 'User'}{' '}
                  <Text style={{ color: '#8B98A5', fontWeight: '500' }}>{timeAgo(c.created_at)}</Text>
                </Text>
                <Text style={{ color: '#0F1419', fontSize: 14, lineHeight: 20, marginTop: 2 }}>{c.content}</Text>
              </View>
            </View>
          ))}

          <View style={{
            flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 8,
          }}>
            <TextInput
              value={articleCommentText}
              onChangeText={setArticleCommentText}
              placeholder="Write a comment..."
              placeholderTextColor="#8B98A5"
              style={{
                flex: 1, minHeight: 42, maxHeight: 100, borderRadius: 20, borderWidth: 1,
                borderColor: 'rgba(0,0,0,0.1)', paddingHorizontal: 14, paddingVertical: 10,
                fontSize: 14, color: '#0F1419', backgroundColor: '#F7F9F9',
              }}
              multiline
            />
            <TouchableOpacity
              onPress={sendArticleComment}
              style={{
                width: 42, height: 42, borderRadius: 21, backgroundColor: '#0F1419',
                alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Icon name="send" size={18} color="#FFFFFF" C={C} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const renderFundCampaignCard = (campaign) => {
    if (!campaign) return null;
    const goal = Number(campaign.goal_amount || 0) || 1;
    const raised = Number(campaign.raised_amount || 0);
    const pct = Math.min(100, Math.round((raised / goal) * 100));
    const timeLabel = campaignTimeLeftLabel(campaign.ends_at);
    const status = campaignStatusOf(campaign);
    const authorName = campaign.author?.display_name || 'Campaign Creator';
    const authorHandle = campaign.author?.username || 'user';
    const authorId = campaign.user_id || campaign.author?.id;
    return (
      <View
        key={String(campaign.id)}
        style={{
          borderRadius: 18,
          borderWidth: 1,
          borderColor: 'rgba(0,0,0,0.08)',
          backgroundColor: '#FFFFFF',
          padding: 16,
          marginBottom: 14,
          shadowColor: '#000',
          shadowOpacity: 0.04,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 2 },
        }}
      >
        {/* Creator — avatar + name + handle (opens profile) */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() => authorId && openUserProfile(authorId)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 }}
        >
          <Avatar
            name={authorName}
            size={40}
            C={{ ...C, border: '#E5E7EB' }}
            uri={campaign.author?.avatar_url}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 15 }} numberOfLines={1}>
                {authorName}
              </Text>
              <VerifiedBadge plan={campaign.author?.subscription_plan} size={15} />
            </View>
            <Text style={{ color: '#8B98A5', fontSize: 13 }} numberOfLines={1}>
              @{authorHandle}
              {campaign.approved ? ' · Approved' : ''}
              {status === 'completed' ? ' · Completed' : ''}
            </Text>
          </View>
        </TouchableOpacity>

        {campaign.cover_url ? (
          <Image
            source={{ uri: campaign.cover_url }}
            style={{ width: '100%', height: 148, borderRadius: 14, marginBottom: 14, backgroundColor: '#EEF0F3' }}
            resizeMode="cover"
          />
        ) : (
          <View style={{
            width: '100%', height: 148, borderRadius: 14, marginBottom: 14,
            backgroundColor: '#F4F5F7',
            alignItems: 'center', justifyContent: 'center',
          }}>
            <Icon name="image-outline" size={28} color="#A0A8B3" C={C} />
            <Text style={{ color: '#A0A8B3', marginTop: 6, fontSize: 13 }}>
              Project cover image
            </Text>
          </View>
        )}
        <Text style={{ color: '#0F1419', fontSize: 18, fontWeight: '800', marginBottom: 6 }} numberOfLines={2}>
          {campaign.title}
        </Text>
        <Text style={{ color: '#536471', fontSize: 14, lineHeight: 20, marginBottom: 14 }} numberOfLines={3}>
          {campaign.description || 'No description yet.'}
        </Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
          <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>
            ${Number(raised).toLocaleString()} raised
          </Text>
          <Text style={{ color: '#8B98A5', fontSize: 13 }}>
            ${Number(goal).toLocaleString()} goal
          </Text>
        </View>
        <View style={{
          height: 8, borderRadius: 4, backgroundColor: '#E8E9EF',
          overflow: 'hidden', marginBottom: 8,
        }}>
          <View style={{
            width: `${pct}%`, height: '100%', borderRadius: 4,
            backgroundColor: '#0F1419',
          }} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 }}>
          <Text style={{ color: '#8B98A5', fontSize: 12 }}>{pct}% funded</Text>
          <Text style={{ color: '#8B98A5', fontSize: 12 }}>{timeLabel}</Text>
        </View>
        {status === 'in_progress' ? (
          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => Alert.alert('Support', 'Payments for VAYPE Fund are coming soon.')}
            style={{
              height: 46, borderRadius: 999, backgroundColor: '#0F1419',
              alignItems: 'center', justifyContent: 'center', marginBottom: 10,
            }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>
              Support {campaign.type === 'donation' ? 'Donation' : 'Project'}
            </Text>
          </TouchableOpacity>
        ) : null}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
          <TouchableOpacity
            onPress={() => {
              const link = `${SHARE_ORIGIN}/fund/${campaign.id}`;
              const kind = campaign.type === 'donation' ? 'Donation' : 'Project';
              const goal = campaign.goal ? ` · Goal ${campaign.goal}` : '';
              const message = `${campaign.title}\nVAYPE Fund ${kind}${goal}\n\n${link}`;
              Share.share({
                message,
                title: campaign.title || 'VAYPE Fund',
                url: link,
              }).catch(() => {});
            }}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 6,
              paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
              borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
              backgroundColor: '#FFFFFF',
            }}
          >
            <Icon name="share-outline" size={16} color="#0F1419" C={C} />
            <Text style={{ color: '#0F1419', fontWeight: '700', fontSize: 13 }}>Share</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderVaypeFund = () => {
    const isProjects = fundTab === 'Projects';
    const list = isProjects ? fundProjects : fundDonations;
    const loading = isProjects ? fundProjectsLoading : fundDonationsLoading;
    const hasMore = isProjects ? fundProjectsHasMore : fundDonationsHasMore;
    const type = isProjects ? 'project' : 'donation';

    return (
      <View style={{ flex: 1, minHeight: '100%', backgroundColor: '#FFFFFF', paddingBottom: 40 }}>
        <View style={{
          height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: 'rgba(0,0,0,0.08)', backgroundColor: '#FFFFFF',
        }}>
          <TouchableOpacity onPress={() => setScreen('Home')} hitSlop={10} style={{ padding: 4 }}>
            <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
          </TouchableOpacity>
          <Text style={{ color: '#0F1419', fontSize: 17, fontWeight: '800' }}>VAYPE Fund</Text>
          <View style={{ width: 28 }} />
        </View>

        <View style={{ paddingHorizontal: 16, paddingTop: 18 }}>
          <Text style={{ color: '#0F1419', fontSize: 28, fontWeight: '900', letterSpacing: -0.5 }}>
            VAYPE Fund
          </Text>
          <Text style={{ color: '#536471', fontSize: 14, marginTop: 6, marginBottom: 18, lineHeight: 20 }}>
            Support projects and make a difference.
          </Text>

          {/* Drafts + My Campaigns */}
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
            <TouchableOpacity
              onPress={openFundDrafts}
              style={{
                flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
                alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
              }}
            >
              <Text style={{ color: '#0F1419', fontWeight: '800' }}>Drafts</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={openMyCampaigns}
              style={{
                flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
                alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
              }}
            >
              <Text style={{ color: '#0F1419', fontWeight: '800' }}>My Campaigns</Text>
            </TouchableOpacity>
          </View>

          {/* Projects / Donations tabs — black selected, no purple */}
          <View style={{
            flexDirection: 'row', gap: 8, marginBottom: 14,
            backgroundColor: '#F4F5F7',
            borderRadius: 14, padding: 4,
          }}>
            {['Projects', 'Donations'].map(tab => {
              const on = fundTab === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  onPress={() => {
                    setFundTab(tab);
                    loadFundCampaigns(tab === 'Projects' ? 'project' : 'donation');
                  }}
                  style={{
                    flex: 1, height: 46, borderRadius: 12,
                    backgroundColor: on ? '#0F1419' : 'transparent',
                    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
                  }}
                >
                  <Icon
                    name={tab === 'Projects' ? 'rocket-outline' : 'heart-outline'}
                    size={18}
                    color={on ? '#FFFFFF' : '#536471'}
                    C={C}
                  />
                  <Text style={{ color: on ? '#FFFFFF' : '#536471', fontWeight: '800' }}>{tab}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            onPress={() => openCreateCampaign(type)}
            style={{
              height: 50, borderRadius: 999, backgroundColor: '#0F1419',
              alignItems: 'center', justifyContent: 'center', marginBottom: 22, flexDirection: 'row', gap: 8,
            }}
          >
            <Icon name="add" size={20} color="#FFFFFF" C={C} />
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>
              {isProjects ? 'Create Project' : 'Create Donation'}
            </Text>
          </TouchableOpacity>

          <Text style={{ color: '#0F1419', fontSize: 18, fontWeight: '800', marginBottom: 12 }}>
            Featured {isProjects ? 'projects' : 'donations'}
          </Text>

          {loading && !list.length ? (
            <ActivityIndicator style={{ marginTop: 30 }} color="#0F1419" />
          ) : !list.length ? (
            <View style={{ paddingVertical: 40, alignItems: 'center' }}>
              <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>No campaigns yet</Text>
              <Text style={{ color: '#536471', textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
                Be the first to create a {isProjects ? 'project' : 'donation'} campaign.
              </Text>
            </View>
          ) : (
            <>
              {list.map(renderFundCampaignCard)}
              {hasMore ? (
                <TouchableOpacity
                  onPress={() => loadFundCampaigns(type, { append: true })}
                  style={{ paddingVertical: 16, alignItems: 'center' }}
                >
                  <Text style={{ color: '#0F1419', fontWeight: '800' }}>Load more</Text>
                </TouchableOpacity>
              ) : (
                <Text style={{ color: '#8B98A5', textAlign: 'center', paddingVertical: 16, fontSize: 13 }}>
                  You're all caught up
                </Text>
              )}
            </>
          )}
        </View>
      </View>
    );
  };

  const publishFundDraft = async (draft) => {
    if (!draft?.id || !user?.id || campaignPublishing) return;
    // Load into form fields then publish with validation
    setEditingCampaignId(draft.id);
    setCampaignComposeType(draft.type || 'project');
    setCampaignTitle(draft.title || '');
    setCampaignDescription(draft.description || '');
    setCampaignGoal(String(draft.goal_amount || ''));
    if (draft.ends_at) {
      const d = new Date(draft.ends_at);
      const isoLocal = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
      setCampaignEndsAt(isoLocal);
    }
    setCampaignCover(draft.cover_url ? { uri: draft.cover_url } : null);
    // Defer publish so state updates apply
    setTimeout(() => saveCampaign('published'), 50);
  };

  const renderFundDrafts = () => {
    const projectDrafts = fundDrafts.filter(c => c.type === 'project');
    const donationDrafts = fundDrafts.filter(c => c.type === 'donation');
    const Section = ({ title, items }) => (
      <View style={{ marginBottom: 22 }}>
        <Text style={{ color: '#0F1419', fontSize: 16, fontWeight: '800', marginBottom: 10 }}>{title}</Text>
        {!items.length ? (
          <Text style={{ color: '#8B98A5', fontSize: 13 }}>No drafts</Text>
        ) : items.map(d => (
          <View
            key={String(d.id)}
            style={{
              borderRadius: 16, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)', padding: 14, marginBottom: 10,
              backgroundColor: '#FFFFFF',
            }}
          >
            <View style={{
              alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
              backgroundColor: 'rgba(0,0,0,0.06)', marginBottom: 8,
            }}>
              <Text style={{ color: '#536471', fontSize: 10, fontWeight: '800' }}>DRAFT</Text>
            </View>
            <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }} numberOfLines={2}>{d.title}</Text>
            <Text style={{ color: '#536471', fontSize: 13, marginTop: 6 }} numberOfLines={2}>
              {d.description || 'No description yet'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <TouchableOpacity
                onPress={() => openEditCampaign(d)}
                style={{
                  flex: 1, height: 42, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)',
                  alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
                }}
              >
                <Text style={{ color: '#0F1419', fontWeight: '800' }}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => publishFundDraft(d)}
                style={{
                  flex: 1, height: 42, borderRadius: 999, backgroundColor: '#0F1419',
                  alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Publish</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
      </View>
    );

    return (
      <View style={{ flex: 1, minHeight: '100%', backgroundColor: '#FFFFFF', paddingBottom: 40 }}>
        <View style={{
          height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: 'rgba(0,0,0,0.08)', backgroundColor: '#FFFFFF',
        }}>
          <TouchableOpacity onPress={() => setScreen('VaypeFund')} hitSlop={10} style={{ padding: 4 }}>
            <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
          </TouchableOpacity>
          <Text style={{ color: '#0F1419', fontSize: 17, fontWeight: '800' }}>Drafts</Text>
          <TouchableOpacity onPress={() => openCreateCampaign(fundTab === 'Donations' ? 'donation' : 'project')} hitSlop={10} style={{ padding: 4 }}>
            <Icon name="add" size={24} color="#0F1419" C={C} />
          </TouchableOpacity>
        </View>
        <View style={{ padding: 16 }}>
          {!projectDrafts.length && !donationDrafts.length ? (
            <View style={{ padding: 40, alignItems: 'center' }}>
              <Icon name="document-text-outline" size={40} color="#A0A8B3" C={C} />
              <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 18, marginTop: 14 }}>No drafts yet</Text>
              <Text style={{ color: '#536471', textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
                Save a project or donation as a draft and it will appear here.
              </Text>
            </View>
          ) : (
            <>
              <Section title="Project drafts" items={projectDrafts} />
              <Section title="Donation drafts" items={donationDrafts} />
            </>
          )}
        </View>
      </View>
    );
  };

  const renderMyCampaigns = () => {
    const filtered = myCampaignsList.filter(c => {
      const st = campaignStatusOf(c);
      return myCampaignsFilter === 'In Progress' ? st === 'in_progress' : st === 'completed';
    });
    return (
      <View style={{ flex: 1, minHeight: '100%', backgroundColor: '#FFFFFF', paddingBottom: 40 }}>
        <View style={{
          height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: 'rgba(0,0,0,0.08)', backgroundColor: '#FFFFFF',
        }}>
          <TouchableOpacity onPress={() => setScreen('VaypeFund')} hitSlop={10} style={{ padding: 4 }}>
            <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
          </TouchableOpacity>
          <Text style={{ color: '#0F1419', fontSize: 17, fontWeight: '800' }}>My Campaigns</Text>
          <View style={{ width: 28 }} />
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
            {['In Progress', 'Completed'].map(f => {
              const on = myCampaignsFilter === f;
              return (
                <TouchableOpacity
                  key={f}
                  onPress={() => setMyCampaignsFilter(f)}
                  style={{
                    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
                    backgroundColor: on ? '#0F1419' : 'transparent',
                    borderWidth: on ? 0 : 1, borderColor: 'rgba(0,0,0,0.12)',
                  }}
                >
                  <Text style={{
                    color: on ? '#FFFFFF' : '#0F1419',
                    fontWeight: '800', fontSize: 13,
                  }}>{f}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {!filtered.length ? (
            <Text style={{ color: '#8B98A5', textAlign: 'center', marginTop: 40 }}>
              No {myCampaignsFilter.toLowerCase()} campaigns yet.
            </Text>
          ) : filtered.map(renderFundCampaignCard)}
        </View>
      </View>
    );
  };

  const renderCreateCampaign = () => {
    const isProject = campaignComposeType === 'project';
    return (
      <View style={{ flex: 1, minHeight: '100%', backgroundColor: '#FFFFFF', paddingBottom: 48 }}>
        <View style={{
          height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: 'rgba(0,0,0,0.08)', backgroundColor: '#FFFFFF',
        }}>
          <TouchableOpacity
            onPress={() => setScreen(editingCampaignId ? 'FundDrafts' : 'VaypeFund')}
            hitSlop={10}
            style={{ padding: 4 }}
          >
            <Icon name="close" size={22} color="#0F1419" C={C} />
          </TouchableOpacity>
          <Text style={{ color: '#0F1419', fontSize: 16, fontWeight: '800' }}>
            {editingCampaignId ? 'Edit campaign' : (isProject ? 'New project' : 'New donation')}
          </Text>
          <View style={{ width: 28 }} />
        </View>

        <View style={{ padding: 16 }}>
          <Text style={{ color: '#8B98A5', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>TITLE</Text>
          <TextInput
            value={campaignTitle}
            onChangeText={setCampaignTitle}
            placeholder={isProject ? 'Project title' : 'Donation title'}
            placeholderTextColor="#8B98A5"
            style={{
              borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
              height: 48, color: '#0F1419', fontSize: 16, marginBottom: 14, backgroundColor: '#F7F9F9',
            }}
          />

          <Text style={{ color: '#8B98A5', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>DESCRIPTION</Text>
          <TextInput
            value={campaignDescription}
            onChangeText={setCampaignDescription}
            placeholder="Describe your campaign..."
            placeholderTextColor="#8B98A5"
            multiline
            textAlignVertical="top"
            style={{
              minHeight: 120, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12,
              paddingHorizontal: 14, paddingTop: 12, color: '#0F1419', fontSize: 15, lineHeight: 22,
              marginBottom: 14, backgroundColor: '#F7F9F9',
            }}
          />

          <Text style={{ color: '#8B98A5', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>GOAL AMOUNT (USD)</Text>
          <TextInput
            value={campaignGoal}
            onChangeText={setCampaignGoal}
            placeholder="10000"
            placeholderTextColor="#8B98A5"
            keyboardType="decimal-pad"
            style={{
              borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
              height: 48, color: '#0F1419', fontSize: 16, marginBottom: 14, backgroundColor: '#F7F9F9',
            }}
          />

          <Text style={{ color: '#8B98A5', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>
            FUNDRAISING END (DATE & TIME)
          </Text>
          <TextInput
            value={campaignEndsAt}
            onChangeText={setCampaignEndsAt}
            placeholder="YYYY-MM-DDTHH:mm"
            placeholderTextColor="#8B98A5"
            style={{
              borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
              height: 48, color: '#0F1419', fontSize: 16, marginBottom: 6, backgroundColor: '#F7F9F9',
            }}
          />
          <Text style={{ color: '#8B98A5', fontSize: 11, marginBottom: 14 }}>
            Format: 2026-12-31T23:59 — required to publish (optional for drafts).
          </Text>

          <TouchableOpacity
            onPress={pickCampaignCover}
            style={{
              height: 48, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
              alignItems: 'center', justifyContent: 'center', marginBottom: 12, backgroundColor: '#F7F9F9',
            }}
          >
            <Text style={{ color: '#0F1419', fontWeight: '700' }}>
              {campaignCover ? 'Change cover image' : 'Add cover image'}
            </Text>
          </TouchableOpacity>
          {campaignCover?.uri ? (
            <Image
              source={{ uri: campaignCover.uri }}
              style={{ width: '100%', height: 150, borderRadius: 12, marginBottom: 16 }}
              resizeMode="cover"
            />
          ) : null}

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <TouchableOpacity
              disabled={campaignPublishing}
              onPress={() => saveCampaign('draft')}
              style={{
                flex: 1, height: 48, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)',
                alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF',
                opacity: campaignPublishing ? 0.6 : 1,
              }}
            >
              <Text style={{ color: '#0F1419', fontWeight: '800' }}>Save draft</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={campaignPublishing}
              onPress={() => saveCampaign('published')}
              style={{
                flex: 1, height: 48, borderRadius: 999, backgroundColor: '#0F1419',
                alignItems: 'center', justifyContent: 'center',
                opacity: campaignPublishing ? 0.6 : 1,
              }}
            >
              {campaignPublishing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>Publish</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  // VAYPE Awards — same General Top 10 data + 5-min cycle as Daily VAYPE
  const renderVaypeAwards = () => {
    const top = Array.isArray(dailyTop10) ? dailyTop10 : [];
    const sorted = [...top].sort((a, b) => Number(a.rank || 99) - Number(b.rank || 99));
    const first = sorted[0] || null;
    const second = sorted[1] || null;
    const third = sorted[2] || null;
    const rest = sorted.slice(3, 10);

    const entryMeta = (r) => {
      if (!r) return null;
      const v = r.daily_vyros || r;
      const author = r.author || {};
      const handle = author.username || 'user';
      const name = author.display_name || handle;
      const avatar = author.avatar_url || null;
      const pts = Number(r.score ?? r.points ?? v?.vote_count ?? v?.votes ?? 0);
      const uid = v?.user_id || author.id || null;
      return { v, author, handle, name, avatar, pts, uid, rank: Number(r.rank || 0) };
    };

    const myEntry = sorted.find(r => {
      const v = r.daily_vyros || r;
      return v?.user_id && user?.id && String(v.user_id) === String(user.id);
    });
    const myRank = myEntry ? Number(myEntry.rank) : null;

    const PodiumCard = ({ entry, place }) => {
      const m = entryMeta(entry);
      if (!m) {
        return (
          <View style={{ flex: 1, alignItems: 'center', opacity: 0.35 }}>
            <Text style={{ color: '#8B98A5', fontSize: 22, fontWeight: '800' }}>#{place}</Text>
            <Text style={{ color: '#8B98A5', fontSize: 12, marginTop: 6 }}>—</Text>
          </View>
        );
      }
      const medalColor = place === 1 ? '#D4A017' : place === 2 ? '#9CA3AF' : '#C08B5C';
      return (
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => m.uid && openUserProfile(m.uid)}
          style={{
            flex: 1,
            alignItems: 'center',
            paddingTop: place === 1 ? 0 : 18,
          }}
        >
          <Icon
            name={place === 1 ? 'trophy' : 'medal-outline'}
            size={place === 1 ? 28 : 22}
            color={medalColor}
            C={C}
          />
          <Text style={{
            color: '#0F1419', fontWeight: '900', fontSize: place === 1 ? 28 : 22, marginTop: 4,
          }}>
            #{place}
          </Text>
          <Avatar name={m.name} size={place === 1 ? 52 : 44} uri={m.avatar} C={{ ...C, border: '#E5E7EB' }} />
          <Text style={{ color: '#0F1419', fontWeight: '700', fontSize: 13, marginTop: 8 }} numberOfLines={1}>
            @{m.handle}
          </Text>
          <Text style={{ color: '#8B98A5', fontSize: 12, marginTop: 2 }}>
            {m.pts ? `${Number(m.pts).toLocaleString()} pts` : `Rank #${place}`}
          </Text>
          {place === 1 ? (
            <View style={{
              marginTop: 8, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999,
              backgroundColor: 'rgba(34,197,94,0.12)',
            }}>
              <Text style={{ color: '#16A34A', fontWeight: '700', fontSize: 11 }}>Winner</Text>
            </View>
          ) : null}
        </TouchableOpacity>
      );
    };

    return (
      <View style={{ flex: 1, minHeight: '100%', backgroundColor: '#F7F8FA', paddingBottom: 48 }}>
        <View style={{
          height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: 'rgba(0,0,0,0.06)', backgroundColor: '#FFFFFF',
        }}>
          <TouchableOpacity onPress={() => setScreen('Home')} hitSlop={10} style={{ padding: 4 }}>
            <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
          </TouchableOpacity>
          <Text style={{ color: '#0F1419', fontSize: 17, fontWeight: '800' }}>VAYPE Awards</Text>
          <View style={{ width: 28 }} />
        </View>

        <View style={{
          marginHorizontal: 16, marginTop: 16, backgroundColor: '#FFFFFF',
          borderRadius: 24, padding: 20,
          borderWidth: 1, borderColor: 'rgba(0,0,0,0.04)',
        }}>
          <Text style={{ color: '#0F1419', fontSize: 28, fontWeight: '900', letterSpacing: -0.4 }}>
            Rewards
          </Text>
          <Text style={{ color: '#8B98A5', fontSize: 14, marginTop: 6, lineHeight: 20 }}>
            Recognizing the voices shaping VAYPE.
          </Text>

          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.08)', marginVertical: 18 }} />

          {/* Your current rank */}
          <Text style={{ color: '#8B98A5', fontSize: 11, fontWeight: '700', letterSpacing: 0.6 }}>
            YOUR CURRENT RANK
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
            <Text style={{ color: '#0F1419', fontSize: 36, fontWeight: '900' }}>
              {myRank ? `#${myRank}` : '—'}
            </Text>
            {myRank && myRank > 10 ? (
              <View style={{
                paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
                backgroundColor: 'rgba(34,197,94,0.12)',
              }}>
                <Text style={{ color: '#16A34A', fontWeight: '700', fontSize: 12 }}>Top 10 next goal</Text>
              </View>
            ) : myRank && myRank <= 10 ? (
              <View style={{
                paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
                backgroundColor: 'rgba(34,197,94,0.12)',
              }}>
                <Text style={{ color: '#16A34A', fontWeight: '700', fontSize: 12 }}>In Top 10</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ color: '#8B98A5', fontSize: 13, marginTop: 6, lineHeight: 18 }}>
            Keep creating, engaging and contributing.
          </Text>

          <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.08)', marginVertical: 18 }} />

          {/* Top 10 header */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <Text style={{ color: '#0F1419', fontSize: 15, fontWeight: '800', letterSpacing: 0.3 }}>
              TOP 10 VAYPE
            </Text>
            <Text style={{ color: '#8B98A5', fontSize: 13 }}>Weekly leaderboard</Text>
          </View>

          {/* Podium 2 · 1 · 3 */}
          <View style={{
            flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between',
            backgroundColor: '#F7F8FA', borderRadius: 18, paddingVertical: 18, paddingHorizontal: 8,
            marginBottom: 8,
          }}>
            <PodiumCard entry={second} place={2} />
            <PodiumCard entry={first} place={1} />
            <PodiumCard entry={third} place={3} />
          </View>

          {/* Ranks 4–10 */}
          {sorted.length === 0 ? (
            <View style={{ paddingVertical: 28, alignItems: 'center' }}>
              <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>No rankings yet</Text>
              <Text style={{ color: '#8B98A5', textAlign: 'center', marginTop: 8, lineHeight: 20, paddingHorizontal: 20 }}>
                Rankings appear after votes on Daily VAYPE (General). Refreshed every 5 minutes.
              </Text>
            </View>
          ) : (
            rest.map((r) => {
              const m = entryMeta(r);
              if (!m) return null;
              return (
                <TouchableOpacity
                  key={String(r.vaype_id || r.id || m.rank)}
                  activeOpacity={0.88}
                  onPress={() => m.uid && openUserProfile(m.uid)}
                  style={{
                    flexDirection: 'row', alignItems: 'center',
                    paddingVertical: 12,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: 'rgba(0,0,0,0.06)',
                  }}
                >
                  <Text style={{
                    width: 28, color: '#0F1419', fontWeight: '800', fontSize: 15, textAlign: 'center',
                  }}>
                    {m.rank || '—'}
                  </Text>
                  <Avatar name={m.name} size={36} uri={m.avatar} C={{ ...C, border: '#E5E7EB' }} />
                  <Text style={{
                    flex: 1, marginLeft: 12, color: '#0F1419', fontWeight: '700', fontSize: 15,
                  }} numberOfLines={1}>
                    @{m.handle}
                  </Text>
                  <Text style={{ color: '#536471', fontSize: 14, fontWeight: '600' }}>
                    {m.pts ? `${Number(m.pts).toLocaleString()} pts` : `Rank #${m.rank}`}
                  </Text>
                </TouchableOpacity>
              );
            })
          )}

          <Text style={{ color: '#8B98A5', fontSize: 11, textAlign: 'center', marginTop: 16 }}>
            Synced with Daily VAYPE · General · updates every 5 min
          </Text>
        </View>
      </View>
    );
  };

  const renderCommunities = () => {
    const filters = ['Trending', 'Latest', 'My Posts', 'My Communities', 'Bookmarks'];
    const joined = (communityList.length ? communityList : DEMO_COMMUNITIES)
      .filter(c => joinedCommunityIds.includes(String(c.id)));
    // Floating + always bottom-right on Home, Explore, and community detail (when joined)
    const showPostFab = !communitySearchOpen
      && !communityComposeOpen
      && communityView !== 'settings'
      && (
        (communityView === 'detail' && joinedCommunityIds.includes(String(selectedCommunity?.id)))
        || (communityView === 'main' && (communityTab === 'Home' || communityTab === 'Explore'))
      );

    const renderCommunityPostCard = (post) => {
      if (!post) return null;
      return (
        <View key={String(post.id)} style={{ backgroundColor: '#FFFFFF' }}>
          {renderPost({
            ...post,
            content: post.content || post.caption || '',
            media: post.media_url ? [{ url: post.media_url, type: post.media_type || 'image' }] : post.media,
          })}
        </View>
      );
    };

    const renderCommunityChip = (c, opts = {}) => {
      if (!c) return null;
      const isJoined = joinedCommunityIds.includes(String(c.id));
      return (
        <TouchableOpacity
          key={String(c.id)}
          activeOpacity={0.88}
          onPress={() => openCommunityDetail(c)}
          style={{
            width: opts.wide ? 220 : 168,
            marginRight: 10,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: 'rgba(0,0,0,0.08)',
            backgroundColor: '#FFFFFF',
            overflow: 'hidden',
          }}
        >
          {c.cover_url ? (
            <Image source={{ uri: c.cover_url }} style={{ width: '100%', height: 72 }} resizeMode="cover" />
          ) : (
            <View style={{ width: '100%', height: 72, backgroundColor: '#EEF0F3', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="image-outline" size={22} color="#A0A8B3" C={C} />
            </View>
          )}
          <View style={{ padding: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{
                width: 32, height: 32, borderRadius: 10,
                backgroundColor: c.logo_bg || '#F1F2F4',
                alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
              }}>
                {c.logo_url ? (
                  <Image source={{ uri: c.logo_url }} style={{ width: 32, height: 32 }} />
                ) : (
                  <Text style={{ color: c.logo_bg ? '#FFFFFF' : '#0F1419', fontWeight: '800', fontSize: 14 }}>
                    {(c.symbol || c.name || 'C').toString().slice(0, 1)}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{c.name}</Text>
                <Text style={{ color: '#8B98A5', fontSize: 11 }} numberOfLines={1}>
                  @{c.username || 'community'} · {c.member_count || 0}
                </Text>
              </View>
            </View>
            <Text style={{ color: isJoined ? X_BLUE : '#536471', fontWeight: '700', fontSize: 11, marginTop: 8 }}>
              {isJoined ? 'Joined' : (c.privacy === 'private' ? 'Private' : 'Public')}
            </Text>
          </View>
        </TouchableOpacity>
      );
    };

    // ---------- Original post inside its community ----------
    if (communityView === 'post' && communityFocusPost) {
      const c = selectedCommunity || communityFocusPost.community || {};
      return (
        <View style={{ flex: 1, minHeight: '100%', backgroundColor: '#FFFFFF', paddingBottom: 90 }}>
          <View style={{
            height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
          }}>
            <TouchableOpacity
              onPress={() => {
                setCommunityFocusPost(null);
                if (selectedCommunity) setCommunityView('detail');
                else setCommunityView('main');
              }}
              hitSlop={10}
              style={{ padding: 4, flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setCommunityFocusPost(null);
                if (selectedCommunity) {
                  setCommunityView('detail');
                }
              }}
              style={{ flex: 1, alignItems: 'center' }}
            >
              <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }} numberOfLines={1}>
                {c.name || 'Community'}
              </Text>
              <Text style={{ color: '#8B98A5', fontSize: 12 }}>Post</Text>
            </TouchableOpacity>
            <View style={{ width: 28 }} />
          </View>
          <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
            {renderCommunityPostCard(communityFocusPost)}
          </ScrollView>
        </View>
      );
    }

    // ---------- Community detail page ----------
    if (communityView === 'detail' && selectedCommunity) {
      const c = selectedCommunity;
      const isJoined = joinedCommunityIds.includes(String(c.id));
      const role = getMyCommunityRole(c.id);
      const canManage = role === 'owner' || role === 'admin';
      const pendingMine = (readCommunityStore('join_requests') || []).some(
        r => String(r.community_id) === String(c.id) && String(r.user_id) === String(user?.id) && r.status === 'pending'
      );
      const canSeePosts = c.privacy !== 'private' || isJoined || canManage;
      let joinLabel = 'Join';
      if (isJoined) joinLabel = 'Joined';
      else if (c.privacy === 'private' && pendingMine) joinLabel = 'Requested';
      else if (c.privacy === 'private') joinLabel = 'Ask to join';

      return (
        <View style={{ flex: 1, minHeight: '100%', backgroundColor: '#FFFFFF', paddingBottom: 90 }}>
          <View style={{
            height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
          }}>
            <TouchableOpacity onPress={() => setCommunityView('main')} hitSlop={10} style={{ padding: 4 }}>
              <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
            </TouchableOpacity>
            <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }} numberOfLines={1}>
              {c.name}
            </Text>
            {canManage ? (
              <TouchableOpacity onPress={() => setCommunityView('settings')} hitSlop={10} style={{ padding: 4 }}>
                <Icon name="settings-outline" size={22} color="#0F1419" C={C} />
              </TouchableOpacity>
            ) : (
              <View style={{ width: 28 }} />
            )}
          </View>

          {c.cover_url ? (
            <Image source={{ uri: c.cover_url }} style={{ width: '100%', height: 140 }} resizeMode="cover" />
          ) : (
            <View style={{ width: '100%', height: 140, backgroundColor: '#EEF0F3', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="image-outline" size={28} color="#A0A8B3" C={C} />
              <Text style={{ color: '#A0A8B3', marginTop: 6, fontSize: 13 }}>Community Cover</Text>
            </View>
          )}

          <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
              <View style={{
                width: 56, height: 56, borderRadius: 16,
                backgroundColor: c.logo_bg || '#F1F2F4',
                alignItems: 'center', justifyContent: 'center', overflow: 'hidden', marginRight: 12,
              }}>
                {c.logo_url ? (
                  <Image source={{ uri: c.logo_url }} style={{ width: 56, height: 56 }} />
                ) : (
                  <Text style={{ color: c.logo_bg ? '#FFFFFF' : '#0F1419', fontWeight: '800', fontSize: 22 }}>
                    {(c.symbol || c.name || 'C').toString().slice(0, 1)}
                  </Text>
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: '#0F1419', fontSize: 20, fontWeight: '800' }}>{c.name}</Text>
                <Text style={{ color: '#8B98A5', marginTop: 2 }}>@{c.username || 'community'}</Text>
                <Text style={{ color: '#8B98A5', marginTop: 2, fontSize: 13 }}>
                  {Number(c.member_count || 0).toLocaleString()} members · {c.privacy === 'private' ? 'Private' : 'Public'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => requestOrJoinCommunity(c)}
                style={{
                  paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999,
                  backgroundColor: isJoined ? X_BLUE : (pendingMine ? '#E8E9EF' : X_BLUE),
                }}
              >
                <Text style={{ color: isJoined || !pendingMine ? '#FFFFFF' : '#0F1419', fontWeight: '800', fontSize: 13 }}>
                  {joinLabel}
                </Text>
              </TouchableOpacity>
            </View>
            {!!c.description && (
              <Text style={{ color: '#536471', marginTop: 12, lineHeight: 20 }}>{c.description}</Text>
            )}
          </View>

          <View style={{
            flexDirection: 'row', marginTop: 16, borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: 'rgba(0,0,0,0.08)',
          }}>
            {['Posts', 'About', 'Members'].map(tab => (
              <TouchableOpacity
                key={tab}
                onPress={() => setCommunityDetailTab(tab)}
                style={{ flex: 1, alignItems: 'center', paddingVertical: 12 }}
              >
                <Text style={{
                  color: communityDetailTab === tab ? '#0F1419' : '#8B98A5',
                  fontWeight: communityDetailTab === tab ? '800' : '600',
                }}>{tab}</Text>
                {communityDetailTab === tab ? (
                  <View style={{
                    position: 'absolute', bottom: 0, height: 3, width: 40, borderRadius: 2, backgroundColor: '#0F1419',
                  }} />
                ) : null}
              </TouchableOpacity>
            ))}
          </View>

          {communityDetailTab === 'Posts' ? (
            !canSeePosts ? (
              <View style={{ padding: 28, alignItems: 'center' }}>
                <Icon name="lock-closed-outline" size={28} color="#A0A8B3" C={C} />
                <Text style={{ color: '#0F1419', fontWeight: '800', marginTop: 10 }}>Private discussions</Text>
                <Text style={{ color: '#536471', textAlign: 'center', marginTop: 6, lineHeight: 20 }}>
                  Request membership to view posts in this community.
                </Text>
              </View>
            ) : !communityDetailPosts.length ? (
              <View style={{
                margin: 16, padding: 18, borderRadius: 16, backgroundColor: '#F4F5F7',
              }}>
                <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>Community member</Text>
                <Text style={{ color: '#536471', marginTop: 6, lineHeight: 20 }}>
                  Welcome to {c.name}! Be the first to start a discussion.
                </Text>
                <Text style={{ color: '#8B98A5', marginTop: 10, fontSize: 13 }}>Like · Reply · Repost · Share</Text>
              </View>
            ) : (
              communityDetailPosts.map(renderCommunityPostCard)
            )
          ) : null}

          {communityDetailTab === 'About' ? (
            <View style={{ padding: 16 }}>
              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 6 }}>Category</Text>
              <Text style={{ color: '#536471', marginBottom: 14 }}>{c.category || 'General'}</Text>
              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 6 }}>Rules</Text>
              <Text style={{ color: '#536471', lineHeight: 20 }}>
                {c.rules || 'Be respectful. No spam. Stay on topic.'}
              </Text>
            </View>
          ) : null}

          {communityDetailTab === 'Members' ? (
            <View style={{ padding: 16 }}>
              {!communityMembers.length ? (
                <Text style={{ color: '#8B98A5' }}>No members listed yet.</Text>
              ) : communityMembers.map((m, i) => (
                <View
                  key={`${m.user_id}-${i}`}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 10,
                    paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: 'rgba(0,0,0,0.06)',
                  }}
                >
                  <Avatar name={m.display_name || 'Member'} size={36} C={{ ...C, border: '#E5E7EB' }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: '#0F1419', fontWeight: '700' }}>{m.display_name || 'Member'}</Text>
                    <Text style={{ color: '#8B98A5', fontSize: 12 }}>@{m.username || 'user'} · {m.role}</Text>
                  </View>
                </View>
              ))}
              {canManage && communityPendingRequests.length > 0 ? (
                <View style={{ marginTop: 18 }}>
                  <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 8 }}>Join requests</Text>
                  {communityPendingRequests.map(r => (
                    <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
                      <Text style={{ flex: 1, color: '#0F1419' }}>@{r.username || 'user'}</Text>
                      <TouchableOpacity
                        onPress={() => {
                          const reqs = readCommunityStore('join_requests').map(x =>
                            x.id === r.id ? { ...x, status: 'approved' } : x
                          );
                          writeCommunityStore('join_requests', reqs);
                          setCommunityPendingRequests(reqs.filter(x => String(x.community_id) === String(c.id) && x.status === 'pending'));
                          // Approve = join that user on this device only if it's us; otherwise record role
                          const roles = readCommunityStore('roles');
                          writeCommunityStore('roles', [
                            { community_id: c.id, user_id: r.user_id, role: 'member', created_at: new Date().toISOString() },
                            ...roles.filter(x => !(String(x.community_id) === String(c.id) && String(x.user_id) === String(r.user_id))),
                          ]);
                        }}
                        style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: X_BLUE }}
                      >
                        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Approve</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Detail FAB rendered at app root (outside drawer transform) */}

          <Modal visible={communityComposeOpen} animationType="slide" onRequestClose={() => setCommunityComposeOpen(false)}>
            <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
              <View style={{
                height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
              }}>
                <TouchableOpacity onPress={() => setCommunityComposeOpen(false)} hitSlop={10}>
                  <Text style={{ color: '#0F1419', fontSize: 16 }}>Cancel</Text>
                </TouchableOpacity>
                <Text style={{ color: '#0F1419', fontWeight: '800' }}>{c.name}</Text>
                <TouchableOpacity
                  disabled={communityPublishing}
                  onPress={async () => {
                    await publishCommunityPost();
                    const all = readCommunityStore('posts').filter(p => String(p.community_id) === String(c.id));
                    setCommunityDetailPosts(all);
                  }}
                  style={{
                    backgroundColor: X_BLUE, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
                    opacity: communityPublishing ? 0.6 : 1,
                  }}
                >
                  <Text style={{ color: '#fff', fontWeight: '800' }}>Publish</Text>
                </TouchableOpacity>
              </View>
              <View style={{ padding: 16 }}>
                <TextInput
                  value={communityComposeText}
                  onChangeText={setCommunityComposeText}
                  placeholder="Share with the community..."
                  placeholderTextColor="#8B98A5"
                  multiline
                  style={{ minHeight: 140, color: '#0F1419', fontSize: 17, lineHeight: 24, textAlignVertical: 'top' }}
                />
                <TouchableOpacity
                  onPress={pickCommunityComposeMedia}
                  style={{
                    marginTop: 16, height: 44, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
                    alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
                  }}
                >
                  <Icon name="image-outline" size={18} color={X_BLUE} C={C} />
                  <Text style={{ color: X_BLUE, fontWeight: '700' }}>
                    {communityComposeMedia ? 'Change media' : 'Add photo or video'}
                  </Text>
                </TouchableOpacity>
              </View>
            </SafeAreaView>
          </Modal>
        </View>
      );
    }

    // ---------- Settings page ----------
    if (communityView === 'settings' && selectedCommunity) {
      const c = selectedCommunity;
      return (
        <View style={{ flex: 1, minHeight: '100%', backgroundColor: '#FFFFFF', paddingBottom: 40 }}>
          <View style={{
            height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
          }}>
            <TouchableOpacity onPress={() => setCommunityView('detail')} hitSlop={10} style={{ padding: 4 }}>
              <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
            </TouchableOpacity>
            <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>Community settings</Text>
            <View style={{ width: 28 }} />
          </View>
          <View style={{ padding: 16 }}>
            <Text style={{ color: '#8B98A5', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>NAME</Text>
            <TextInput
              defaultValue={c.name}
              onEndEditing={(e) => saveCommunitySettings({ name: e.nativeEvent.text.trim() || c.name })}
              style={{
                borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                height: 48, color: '#0F1419', marginBottom: 14, backgroundColor: '#F7F9F9',
              }}
            />
            <Text style={{ color: '#8B98A5', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>USERNAME</Text>
            <TextInput
              defaultValue={c.username}
              autoCapitalize="none"
              onEndEditing={(e) => saveCommunitySettings({ username: slugifyCommunityUsername(e.nativeEvent.text) || c.username })}
              style={{
                borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                height: 48, color: '#0F1419', marginBottom: 14, backgroundColor: '#F7F9F9',
              }}
            />
            <Text style={{ color: '#8B98A5', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>DESCRIPTION</Text>
            <TextInput
              defaultValue={c.description}
              multiline
              onEndEditing={(e) => saveCommunitySettings({ description: e.nativeEvent.text })}
              style={{
                borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                minHeight: 90, color: '#0F1419', marginBottom: 14, backgroundColor: '#F7F9F9', textAlignVertical: 'top', paddingTop: 12,
              }}
            />
            <Text style={{ color: '#8B98A5', fontSize: 12, fontWeight: '700', marginBottom: 6 }}>RULES</Text>
            <TextInput
              defaultValue={c.rules}
              multiline
              onEndEditing={(e) => saveCommunitySettings({ rules: e.nativeEvent.text })}
              style={{
                borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                minHeight: 90, color: '#0F1419', marginBottom: 14, backgroundColor: '#F7F9F9', textAlignVertical: 'top', paddingTop: 12,
              }}
            />

            <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 8 }}>Privacy</Text>
            {['public', 'private'].map(p => (
              <TouchableOpacity
                key={p}
                onPress={() => saveCommunitySettings({ privacy: p })}
                style={{
                  padding: 14, borderRadius: 12, borderWidth: 1, marginBottom: 8,
                  borderColor: c.privacy === p ? X_BLUE : 'rgba(0,0,0,0.1)',
                  backgroundColor: c.privacy === p ? 'rgba(29,155,240,0.06)' : '#FFFFFF',
                }}
              >
                <Text style={{ color: '#0F1419', fontWeight: '700' }}>{p === 'public' ? 'Public' : 'Private'}</Text>
                <Text style={{ color: '#8B98A5', fontSize: 12, marginTop: 2 }}>
                  {p === 'public' ? 'Anyone can discover, join and view posts.' : 'Only approved members can access discussions.'}
                </Text>
              </TouchableOpacity>
            ))}

            <Text style={{ color: '#0F1419', fontWeight: '800', marginTop: 12, marginBottom: 8 }}>Who can post</Text>
            {['members', 'admins'].map(p => (
              <TouchableOpacity
                key={p}
                onPress={() => saveCommunitySettings({ posting_permission: p })}
                style={{
                  padding: 14, borderRadius: 12, borderWidth: 1, marginBottom: 8,
                  borderColor: (c.posting_permission || 'members') === p ? X_BLUE : 'rgba(0,0,0,0.1)',
                }}
              >
                <Text style={{ color: '#0F1419', fontWeight: '700' }}>
                  {p === 'members' ? 'All members' : 'Admins & moderators only'}
                </Text>
              </TouchableOpacity>
            ))}

            <TouchableOpacity
              onPress={deleteCommunity}
              style={{
                marginTop: 20, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#F4212E',
                alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Text style={{ color: '#F4212E', fontWeight: '800' }}>Delete community</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }

    return (
      <View style={{
        flex: 1,
        minHeight: Platform.OS === 'web' ? '100vh' : SCREEN_H,
        backgroundColor: '#FFFFFF',
        paddingBottom: 80,
        position: 'relative',
      }}>
        {/* Header */}
        <View style={{
          height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: 'rgba(0,0,0,0.08)', backgroundColor: '#FFFFFF',
        }}>
          <TouchableOpacity onPress={() => setScreen('Home')} hitSlop={10} style={{ padding: 4 }}>
            <Icon name="arrow-back" size={22} color="#0F1419" C={C} />
          </TouchableOpacity>
          <Text style={{ color: '#0F1419', fontSize: 20, fontWeight: '800' }}>Community</Text>
          <TouchableOpacity
            onPress={() => {
              setCommunitySearchOpen(v => !v);
              if (communitySearchOpen) {
                setCommunitySearchText('');
                setCommunitySearchResults({ communities: [], posts: [] });
              }
            }}
            hitSlop={10}
            style={{ padding: 4 }}
          >
            <Icon name="search" size={22} color="#0F1419" C={C} />
          </TouchableOpacity>
        </View>

        {/* Search */}
        {communitySearchOpen ? (
          <View style={{ paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#FFFFFF' }}>
            <View style={{
              height: 42, borderRadius: 21, backgroundColor: '#F4F5F7',
              flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8,
            }}>
              <Icon name="search" size={18} color="#8B98A5" C={C} />
              <TextInput
                value={communitySearchText}
                onChangeText={(t) => { setCommunitySearchText(t); runCommunitySearch(t); }}
                placeholder="Search communities, posts, topics"
                placeholderTextColor="#8B98A5"
                style={{ flex: 1, color: '#0F1419', fontSize: 15, paddingVertical: 8 }}
                autoFocus
              />
            </View>
            {!!communitySearchText.trim() && (
              <View style={{ marginTop: 12 }}>
                <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 8 }}>Communities</Text>
                {!communitySearchResults.communities.length ? (
                  <Text style={{ color: '#8B98A5', marginBottom: 12 }}>No matching communities</Text>
                ) : communitySearchResults.communities.map(c => (
                  <TouchableOpacity
                    key={String(c.id)}
                    onPress={() => {
                      setCommunitySearchOpen(false);
                      openCommunityDetail(c);
                    }}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 10,
                      paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: 'rgba(0,0,0,0.06)',
                    }}
                  >
                    <View style={{
                      width: 36, height: 36, borderRadius: 10, backgroundColor: '#0F1419',
                      alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                    }}>
                      {c.logo_url ? (
                        <Image source={{ uri: c.logo_url }} style={{ width: 36, height: 36 }} />
                      ) : (
                        <Text style={{ color: '#fff', fontWeight: '800' }}>
                          {(c.symbol || c.name || 'C').toString().slice(0, 1)}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: '#0F1419', fontWeight: '700' }}>{c.name}</Text>
                      <Text style={{ color: '#8B98A5', fontSize: 12 }} numberOfLines={1}>
                        @{c.username || 'community'} · {c.description || c.category}
                      </Text>
                    </View>
                    <Text style={{ color: X_BLUE, fontWeight: '700', fontSize: 12 }}>
                      {joinedCommunityIds.includes(String(c.id)) ? 'Joined' : (c.privacy === 'private' ? 'Private' : 'View')}
                    </Text>
                  </TouchableOpacity>
                ))}
                <Text style={{ color: '#0F1419', fontWeight: '800', marginTop: 14, marginBottom: 8 }}>Posts</Text>
                {!communitySearchResults.posts.length ? (
                  <Text style={{ color: '#8B98A5' }}>No matching posts</Text>
                ) : communitySearchResults.posts.map(renderCommunityPostCard)}
              </View>
            )}
          </View>
        ) : null}

        {/* Tabs: Home / Explore / Create */}
        <View style={{
          flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: 'rgba(0,0,0,0.08)', backgroundColor: '#FFFFFF',
        }}>
          {['Home', 'Explore', 'Create'].map(tab => (
            <TouchableOpacity
              key={tab}
              onPress={() => {
                setCommunityTab(tab);
                setCommunitySearchOpen(false);
                if (tab === 'Home') loadCommunityPosts({ tab: 'Home', filter: communityHomeFilter });
                if (tab === 'Explore') loadCommunityPosts({ tab: 'Explore', category: communityExploreCategory });
              }}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 14, position: 'relative' }}
            >
              <Text style={{
                color: communityTab === tab ? '#0F1419' : '#8B98A5',
                fontWeight: communityTab === tab ? '800' : '600',
                fontSize: 15,
              }}>{tab}</Text>
              {communityTab === tab ? (
                <View style={{
                  position: 'absolute', bottom: 0, height: 3, width: 48, borderRadius: 2,
                  backgroundColor: '#0F1419',
                }} />
              ) : null}
            </TouchableOpacity>
          ))}
        </View>

        {/* HOME */}
        {communityTab === 'Home' && !communitySearchOpen ? (
          <View style={{ flex: 1 }}>
            {/* Fixed-height chip row — prevents RN Web stretch into tall bars */}
            <View style={{ height: 52, justifyShrink: 0 }}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flexGrow: 0, height: 52 }}
                contentContainerStyle={{
                  paddingHorizontal: 12,
                  alignItems: 'center',
                  height: 52,
                  flexDirection: 'row',
                }}
              >
                {filters.map(f => {
                  const on = communityHomeFilter === f;
                  return (
                    <TouchableOpacity
                      key={f}
                      onPress={() => {
                        setCommunityHomeFilter(f);
                        if (f === 'My Communities') {
                          loadCommunityCatalog();
                          loadJoinedCommunities();
                        } else {
                          loadCommunityPosts({ tab: 'Home', filter: f });
                        }
                      }}
                      style={{
                        height: 34,
                        paddingHorizontal: 14,
                        borderRadius: 999,
                        backgroundColor: on ? '#0F1419' : '#F1F2F4',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: 8,
                        flexShrink: 0,
                        alignSelf: 'center',
                      }}
                    >
                      <Text style={{ color: on ? '#FFFFFF' : '#0F1419', fontWeight: '700', fontSize: 13 }}>{f}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {communityHomeFilter === 'My Communities' ? (
              <View style={{ paddingHorizontal: 16 }}>
                {!joined.length ? (
                  <View style={{ padding: 28, alignItems: 'center' }}>
                    <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>No communities yet</Text>
                    <Text style={{ color: '#536471', textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
                      Join communities from Explore or Search, then discuss here.
                    </Text>
                  </View>
                ) : joined.map(c => (
                  <TouchableOpacity
                    key={String(c.id)}
                    activeOpacity={0.88}
                    onPress={() => openCommunityDetail(c)}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 12,
                      paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: 'rgba(0,0,0,0.06)',
                    }}
                  >
                    <View style={{
                      width: 44, height: 44, borderRadius: 12, backgroundColor: '#0F1419',
                      alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                    }}>
                      {c.logo_url ? (
                        <Image source={{ uri: c.logo_url }} style={{ width: 44, height: 44 }} />
                      ) : (
                        <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>
                          {(c.symbol || c.name || 'C').toString().slice(0, 1)}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: '#0F1419', fontWeight: '800' }}>{c.name}</Text>
                      <Text style={{ color: '#8B98A5', fontSize: 12 }} numberOfLines={1}>
                        @{c.username || 'community'} · {c.category} · {c.member_count || 0} members
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => requestOrJoinCommunity(c)}>
                      <Text style={{ color: X_BLUE, fontWeight: '700' }}>Leave</Text>
                    </TouchableOpacity>
                  </TouchableOpacity>
                ))}
              </View>
            ) : (
              <>
                {communityPostsLoading && !communityPosts.length ? (
                  <ActivityIndicator style={{ marginTop: 40 }} color="#0F1419" />
                ) : !communityPosts.length ? (
                  <View style={{
                    marginHorizontal: 16, marginTop: 8, padding: 18, borderRadius: 16,
                    backgroundColor: '#F4F5F7',
                  }}>
                    <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>Community post</Text>
                    <Text style={{ color: '#536471', marginTop: 6, lineHeight: 20 }}>
                      Discussions from VAYPE communities appear here.
                    </Text>
                    <Text style={{ color: '#8B98A5', marginTop: 10, fontSize: 13 }}>
                      Like · Reply · Repost · Share
                    </Text>
                  </View>
                ) : (
                  communityPosts.map(renderCommunityPostCard)
                )}
                {communityPostsLoadingMore ? (
                  <ActivityIndicator style={{ marginVertical: 16 }} color="#0F1419" />
                ) : null}
                {!communityPostsHasMore && communityPosts.length > 0 ? (
                  <Text style={{ color: '#8B98A5', textAlign: 'center', paddingVertical: 16, fontSize: 13 }}>
                    You're all caught up
                  </Text>
                ) : communityPostsHasMore && communityPosts.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => loadCommunityPosts({ append: true, tab: 'Home', filter: communityHomeFilter })}
                    style={{ paddingVertical: 16, alignItems: 'center' }}
                  >
                    <Text style={{ color: '#0F1419', fontWeight: '800' }}>Load more</Text>
                  </TouchableOpacity>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {/* EXPLORE — discover communities + category posts */}
        {communityTab === 'Explore' && !communitySearchOpen ? (
          <View style={{ flex: 1 }}>
            {/* Category chips on top — fixed height to avoid stretch */}
            <View style={{ height: 52, flexShrink: 0 }}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flexGrow: 0, height: 52 }}
                contentContainerStyle={{
                  paddingHorizontal: 12, alignItems: 'center', height: 52, flexDirection: 'row',
                }}
              >
                {COMMUNITY_CATEGORIES.map(cat => {
                  const on = communityExploreCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => {
                        setCommunityExploreCategory(cat);
                        loadCommunityPosts({ tab: 'Explore', category: cat });
                      }}
                      style={{
                        height: 34, paddingHorizontal: 14, borderRadius: 999,
                        backgroundColor: on ? '#0F1419' : '#F1F2F4',
                        alignItems: 'center', justifyContent: 'center',
                        marginRight: 8, flexShrink: 0, alignSelf: 'center',
                      }}
                    >
                      <Text style={{ color: on ? '#FFFFFF' : '#0F1419', fontWeight: '700', fontSize: 13 }}>{cat}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {/* Discover communities — each community appears in only ONE section */}
            {(() => {
              const all = (communityList.length ? communityList : DEMO_COMMUNITIES)
                .filter(c => c.privacy !== 'private' || joinedCommunityIds.includes(String(c.id)));
              const byCat = communityExploreCategory === 'General'
                ? all
                : all.filter(c => c.category === communityExploreCategory);
              const byMembers = [...byCat].sort((a, b) => Number(b.member_count || 0) - Number(a.member_count || 0));
              const byDate = [...byCat].sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
              const used = new Set();
              const take = (list, n = 5) => {
                const out = [];
                for (const c of list) {
                  const id = String(c.id);
                  if (used.has(id)) continue;
                  used.add(id);
                  out.push(c);
                  if (out.length >= n) break;
                }
                return out;
              };
              // Split uniquely: top members → Trending, next → Popular, newest unused → New, unjoined unused → Recommended
              const trending = take(byMembers, Math.min(5, Math.ceil(byCat.length / 3) || 1));
              const popular = take(byMembers, Math.min(5, Math.ceil(byCat.length / 3) || 1));
              const newer = take(byDate, Math.min(5, Math.ceil(byCat.length / 3) || 1));
              const recommended = take(
                byCat.filter(c => !joinedCommunityIds.includes(String(c.id))),
                5
              );
              const sections = [
                { key: 'trending', title: 'Trending Communities', list: trending },
                { key: 'popular', title: 'Popular Communities', list: popular },
                { key: 'newer', title: 'New Communities', list: newer },
                { key: 'recommended', title: 'Recommended Communities', list: recommended },
              ].filter(sec => (sec.list || []).length > 0);
              return (
                <View style={{ marginBottom: 8 }}>
                  <Text style={{
                    color: '#0F1419', fontWeight: '800', fontSize: 16, paddingHorizontal: 16, marginBottom: 10,
                  }}>Discover communities</Text>
                  {sections.map(sec => (
                    <View key={sec.key} style={{ marginBottom: 14 }}>
                      <View style={{
                        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                        paddingHorizontal: 16, marginBottom: 8,
                      }}>
                        <Text style={{ color: '#0F1419', fontWeight: '700', fontSize: 14 }}>{sec.title}</Text>
                      </View>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>
                        {sec.list.map(c => renderCommunityChip(c))}
                      </ScrollView>
                    </View>
                  ))}
                  {!sections.length ? (
                    <Text style={{ color: '#8B98A5', paddingHorizontal: 16, marginBottom: 12 }}>
                      No communities in this category yet.
                    </Text>
                  ) : null}
                </View>
              );
            })()}

            <Text style={{
              color: '#0F1419', fontWeight: '800', fontSize: 16, paddingHorizontal: 16, marginBottom: 8, marginTop: 4,
            }}>
              Posts · {communityExploreCategory}
            </Text>

            {communityPostsLoading && !communityPosts.length ? (
              <ActivityIndicator style={{ marginTop: 24 }} color="#0F1419" />
            ) : !communityPosts.length ? (
              <View style={{ padding: 28, alignItems: 'center' }}>
                <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>No posts in {communityExploreCategory}</Text>
                <Text style={{ color: '#536471', textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
                  Join a community and publish with the + button to start the discussion.
                </Text>
              </View>
            ) : (
              communityPosts.map(renderCommunityPostCard)
            )}
            {communityPostsHasMore && communityPosts.length > 0 ? (
              <TouchableOpacity
                onPress={() => loadCommunityPosts({ append: true, tab: 'Explore', category: communityExploreCategory })}
                style={{ paddingVertical: 16, alignItems: 'center' }}
              >
                <Text style={{ color: '#0F1419', fontWeight: '800' }}>Load more</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* CREATE COMMUNITY — one community per user */}
        {communityTab === 'Create' && !communitySearchOpen ? (
          <View style={{ flex: 1, paddingBottom: 40 }}>
            {(() => {
              const owned = (communityList || []).filter(c =>
                String(c.owner_id) === String(user?.id) || String(c.created_by) === String(user?.id)
              );
              if (owned.length > 0) {
                return (
                  <View style={{ padding: 16 }}>
                    <Text style={{ color: '#0F1419', fontSize: 22, fontWeight: '800' }}>Your community</Text>
                    <Text style={{ color: '#536471', marginTop: 6, marginBottom: 16, lineHeight: 20 }}>
                      You can create one community. Open yours below to manage settings or post.
                    </Text>
                    {owned.map(c => (
                      <TouchableOpacity
                        key={String(c.id)}
                        activeOpacity={0.9}
                        onPress={() => openCommunityDetail(c)}
                        style={{
                          borderRadius: 16, borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)',
                          backgroundColor: '#FFFFFF', overflow: 'hidden', marginBottom: 12,
                        }}
                      >
                        {c.cover_url ? (
                          <Image source={{ uri: c.cover_url }} style={{ width: '100%', height: 100 }} resizeMode="cover" />
                        ) : (
                          <View style={{ height: 80, backgroundColor: '#F1F2F4' }} />
                        )}
                        <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                          <View style={{
                            width: 48, height: 48, borderRadius: 14, backgroundColor: '#0F1419',
                            alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                          }}>
                            {c.logo_url ? (
                              <Image source={{ uri: c.logo_url }} style={{ width: 48, height: 48 }} />
                            ) : (
                              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18 }}>
                                {(c.symbol || c.name || 'C').toString().slice(0, 1)}
                              </Text>
                            )}
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 16 }}>{c.name}</Text>
                            <Text style={{ color: '#8B98A5', fontSize: 13 }}>
                              @{c.username || 'community'} · {c.member_count || 1} members
                            </Text>
                          </View>
                          <Icon name="chevron-forward" size={18} color="#8B98A5" C={C} />
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                );
              }
              return null;
            })()}
            {(communityList || []).some(c =>
              String(c.owner_id) === String(user?.id) || String(c.created_by) === String(user?.id)
            ) ? null : (
            <View>
            <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 }}>
              <Text style={{ color: '#0F1419', fontSize: 22, fontWeight: '800' }}>Create Community</Text>
              <Text style={{ color: '#536471', marginTop: 6, lineHeight: 20 }}>
                Create a space for people to connect, share and discuss their interests.
              </Text>
            </View>

            <View style={{ paddingHorizontal: 16 }}>
              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 8 }}>Community Cover</Text>
              <TouchableOpacity
                onPress={async () => {
                  try {
                    const result = await ImagePicker.launchImageLibraryAsync({
                      mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85,
                    });
                    if (!result.canceled && result.assets?.[0]) {
                      setCcCover({ uri: result.assets[0].uri, mimeType: result.assets[0].mimeType, fileName: result.assets[0].fileName });
                    }
                  } catch (_) {}
                }}
                style={{
                  height: 120, borderRadius: 16, backgroundColor: '#F4F5F7', marginBottom: 16,
                  alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                }}
              >
                {ccCover?.uri ? (
                  <Image source={{ uri: ccCover.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                ) : (
                  <>
                    <Icon name="image-outline" size={26} color="#A0A8B3" C={C} />
                    <Text style={{ color: '#536471', marginTop: 6, fontWeight: '600' }}>Upload Cover Image</Text>
                    <Text style={{ color: '#8B98A5', fontSize: 12, marginTop: 2 }}>Recommended: 1500 × 500 px</Text>
                  </>
                )}
              </TouchableOpacity>

              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 8 }}>Community Profile Picture</Text>
              <TouchableOpacity
                onPress={async () => {
                  try {
                    const result = await ImagePicker.launchImageLibraryAsync({
                      mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.85,
                    });
                    if (!result.canceled && result.assets?.[0]) {
                      setCcLogo({ uri: result.assets[0].uri, mimeType: result.assets[0].mimeType, fileName: result.assets[0].fileName });
                    }
                  } catch (_) {}
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}
              >
                <View style={{
                  width: 64, height: 64, borderRadius: 32, backgroundColor: '#F1F2F4',
                  alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
                }}>
                  {ccLogo?.uri ? (
                    <Image source={{ uri: ccLogo.uri }} style={{ width: 64, height: 64 }} />
                  ) : (
                    <Icon name="people" size={26} color="#A0A8B3" C={C} />
                  )}
                </View>
                <View>
                  <Text style={{ color: '#0F1419', fontWeight: '700' }}>Upload Community Logo</Text>
                  <Text style={{ color: '#8B98A5', fontSize: 12 }}>Square image, preferably 400 × 400 px</Text>
                </View>
              </TouchableOpacity>

              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 6 }}>Community Name</Text>
              <TextInput
                value={ccName}
                onChangeText={(t) => {
                  setCcName(t);
                  if (!ccUsername || ccUsername === slugifyCommunityUsername(ccName)) {
                    setCcUsername(slugifyCommunityUsername(t));
                  }
                }}
                placeholder="Enter community name"
                placeholderTextColor="#8B98A5"
                style={{
                  borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                  height: 48, color: '#0F1419', marginBottom: 14, backgroundColor: '#FFFFFF',
                }}
              />

              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 6 }}>Community Username</Text>
              <TextInput
                value={ccUsername}
                onChangeText={(t) => setCcUsername(slugifyCommunityUsername(t))}
                placeholder="e.g. technologyhub"
                placeholderTextColor="#8B98A5"
                autoCapitalize="none"
                style={{
                  borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                  height: 48, color: '#0F1419', marginBottom: 4, backgroundColor: '#FFFFFF',
                }}
              />
              <Text style={{ color: '#8B98A5', fontSize: 12, marginBottom: 14 }}>
                Unique community URL: vaype.com/c/{ccUsername || 'username'}
              </Text>

              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 6 }}>Description</Text>
              <TextInput
                value={ccDescription}
                onChangeText={setCcDescription}
                placeholder="What is this community about?"
                placeholderTextColor="#8B98A5"
                multiline
                style={{
                  borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                  minHeight: 90, color: '#0F1419', marginBottom: 14, backgroundColor: '#FFFFFF',
                  textAlignVertical: 'top', paddingTop: 12,
                }}
              />

              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 6 }}>Category</Text>
              <TouchableOpacity
                onPress={() => setCcCategoryOpen(v => !v)}
                style={{
                  borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                  height: 48, marginBottom: 8, backgroundColor: '#FFFFFF',
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                }}
              >
                <Text style={{ color: ccCategory ? '#0F1419' : '#8B98A5' }}>
                  {ccCategory || 'Select category'}
                </Text>
                <Icon name="chevron-down" size={18} color="#8B98A5" C={C} />
              </TouchableOpacity>
              {ccCategoryOpen ? (
                <View style={{
                  borderWidth: 1, borderColor: 'rgba(0,0,0,0.08)', borderRadius: 12,
                  marginBottom: 14, maxHeight: 180, overflow: 'hidden',
                }}>
                  <ScrollView>
                    {COMMUNITY_CATEGORIES.filter(c => c !== 'More').map(cat => (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => { setCcCategory(cat); setCcCategoryOpen(false); }}
                        style={{
                          paddingHorizontal: 14, paddingVertical: 12,
                          backgroundColor: ccCategory === cat ? 'rgba(29,155,240,0.08)' : '#FFFFFF',
                          borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.06)',
                        }}
                      >
                        <Text style={{ color: '#0F1419', fontWeight: ccCategory === cat ? '800' : '500' }}>{cat}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 8, marginTop: 4 }}>Community Privacy</Text>
              {[
                { id: 'public', title: 'Public', desc: 'Anyone can discover, join and view posts.', recommended: true },
                { id: 'private', title: 'Private', desc: 'Only approved members can access discussions.', recommended: false },
              ].map(opt => (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => setCcPrivacy(opt.id)}
                  style={{
                    padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 10,
                    borderColor: ccPrivacy === opt.id ? X_BLUE : 'rgba(0,0,0,0.1)',
                    backgroundColor: ccPrivacy === opt.id ? 'rgba(29,155,240,0.05)' : '#FFFFFF',
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Icon name={opt.id === 'public' ? 'globe-outline' : 'lock-closed-outline'} size={18} color="#0F1419" C={C} />
                      <Text style={{ color: '#0F1419', fontWeight: '800' }}>{opt.title}</Text>
                    </View>
                    {opt.recommended ? (
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(34,197,94,0.12)' }}>
                        <Text style={{ color: '#16A34A', fontWeight: '700', fontSize: 11 }}>Recommended</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={{ color: '#536471', marginTop: 6, fontSize: 13, lineHeight: 18 }}>{opt.desc}</Text>
                </TouchableOpacity>
              ))}

              {ccPrivacy === 'private' ? (
                <View style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
                  paddingVertical: 12, marginBottom: 8,
                }}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <Text style={{ color: '#0F1419', fontWeight: '700' }}>Allow membership requests</Text>
                    <Text style={{ color: '#8B98A5', fontSize: 12, marginTop: 2 }}>Users request to join private communities.</Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setCcAllowRequests(v => !v)}
                    style={{
                      paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
                      backgroundColor: ccAllowRequests ? 'rgba(34,197,94,0.15)' : '#E8E9EF',
                    }}
                  >
                    <Text style={{ color: ccAllowRequests ? '#16A34A' : '#536471', fontWeight: '800', fontSize: 12 }}>
                      {ccAllowRequests ? 'On' : 'Off'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <Text style={{ color: '#0F1419', fontWeight: '800', marginBottom: 6, marginTop: 6 }}>Community Rules</Text>
              <TextInput
                value={ccRules}
                onChangeText={setCcRules}
                placeholder="Add rules for your community..."
                placeholderTextColor="#8B98A5"
                multiline
                style={{
                  borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)', borderRadius: 12, paddingHorizontal: 14,
                  minHeight: 80, color: '#0F1419', marginBottom: 18, backgroundColor: '#FFFFFF',
                  textAlignVertical: 'top', paddingTop: 12,
                }}
              />

              <TouchableOpacity
                disabled={communityCreating}
                onPress={createCommunity}
                style={{
                  height: 52, borderRadius: 14, backgroundColor: X_BLUE,
                  alignItems: 'center', justifyContent: 'center',
                  opacity: communityCreating ? 0.6 : 1, marginBottom: 10,
                }}
              >
                {communityCreating ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>Create Community</Text>
                )}
              </TouchableOpacity>
              <Text style={{ color: '#8B98A5', fontSize: 12, textAlign: 'center', marginBottom: 24 }}>
                By creating a community, you agree to VAYPE's Community Guidelines.
              </Text>
            </View>
            </View>
            )}
          </View>
        ) : null}

        {/* Inner FAB removed — rendered outside drawer transform at app root */}
        {false && showPostFab ? (
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => {
              loadJoinedCommunities();
              loadCommunityCatalog();
              if (!joinedCommunityIds.length) {
                Alert.alert(
                  'Join a community first',
                  'Join at least one community to publish. Open Explore or Search to join.',
                );
                return;
              }
              setCommunityFabSheet(true);
            }}
            style={{
              position: Platform.OS === 'web' ? 'fixed' : 'absolute',
              right: 18,
              bottom: 24 + WEB_BROWSER_CHROME,
              width: 56,
              height: 56,
              borderRadius: 28,
              backgroundColor: X_BLUE,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: '#000',
              shadowOpacity: 0.22,
              shadowRadius: 10,
              shadowOffset: { width: 0, height: 4 },
              elevation: 12,
              zIndex: 1000,
            }}
          >
            <Icon name="add" size={30} color="#FFFFFF" C={C} />
          </TouchableOpacity>
        ) : null}

        {/* Community picker sheet */}
        <Modal visible={communityFabSheet} transparent animationType="slide" onRequestClose={() => setCommunityFabSheet(false)}>
          <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={() => setCommunityFabSheet(false)} />
          <View style={{
            backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20,
            padding: 16, paddingBottom: 28 + WEB_BROWSER_CHROME, maxHeight: '55%',
          }}>
            <Text style={{ color: '#0F1419', fontWeight: '800', fontSize: 17, marginBottom: 12 }}>
              Post in a community
            </Text>
            <ScrollView>
              {joined.length === 0 ? (
                <Text style={{ color: '#536471', paddingVertical: 20, textAlign: 'center' }}>
                  You have not joined any communities yet.
                </Text>
              ) : joined.map(c => (
                <TouchableOpacity
                  key={String(c.id)}
                  onPress={() => {
                    setCommunityComposeTarget(c);
                    setCommunityFabSheet(false);
                    setCommunityComposeOpen(true);
                  }}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 12,
                    paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth,
                    borderBottomColor: 'rgba(0,0,0,0.06)',
                  }}
                >
                  <View style={{
                    width: 40, height: 40, borderRadius: 10, backgroundColor: '#0F1419',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Text style={{ color: '#fff', fontWeight: '800' }}>
                      {(c.symbol || c.name || 'C').toString().slice(0, 1)}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: '#0F1419', fontWeight: '700' }}>{c.name}</Text>
                    <Text style={{ color: '#8B98A5', fontSize: 12 }}>{c.category}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </Modal>

        {/* Composer */}
        <Modal visible={communityComposeOpen} animationType="slide" onRequestClose={() => setCommunityComposeOpen(false)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
            <View style={{
              height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(0,0,0,0.08)',
            }}>
              <TouchableOpacity onPress={() => setCommunityComposeOpen(false)} hitSlop={10}>
                <Text style={{ color: '#0F1419', fontSize: 16 }}>Cancel</Text>
              </TouchableOpacity>
              <Text style={{ color: '#0F1419', fontWeight: '800' }}>
                {communityComposeTarget?.name || 'Community'}
              </Text>
              <TouchableOpacity
                disabled={communityPublishing}
                onPress={publishCommunityPost}
                style={{
                  backgroundColor: X_BLUE, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999,
                  opacity: communityPublishing ? 0.6 : 1,
                }}
              >
                {communityPublishing ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: '#fff', fontWeight: '800' }}>Publish</Text>
                )}
              </TouchableOpacity>
            </View>
            <View style={{ padding: 16 }}>
              {communityComposeTarget ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <View style={{
                    width: 22, height: 22, borderRadius: 6, backgroundColor: 'rgba(29,155,240,0.12)',
                    alignItems: 'center', justifyContent: 'center',
                  }}>
                    <Text style={{ color: X_BLUE, fontSize: 11, fontWeight: '800' }}>
                      {(communityComposeTarget.symbol || communityComposeTarget.name || 'C').toString().slice(0, 1)}
                    </Text>
                  </View>
                  <Text style={{ color: X_BLUE, fontWeight: '700' }}>{communityComposeTarget.name}</Text>
                </View>
              ) : null}
              <TextInput
                value={communityComposeText}
                onChangeText={setCommunityComposeText}
                placeholder="Share with the community..."
                placeholderTextColor="#8B98A5"
                multiline
                style={{ minHeight: 140, color: '#0F1419', fontSize: 17, lineHeight: 24, textAlignVertical: 'top' }}
              />
              {communityComposeMedia?.uri ? (
                <Image
                  source={{ uri: communityComposeMedia.uri }}
                  style={{ width: '100%', height: 180, borderRadius: 14, marginTop: 12 }}
                  resizeMode="cover"
                />
              ) : null}
              <TouchableOpacity
                onPress={pickCommunityComposeMedia}
                style={{
                  marginTop: 16, height: 44, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(0,0,0,0.1)',
                  alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8,
                }}
              >
                <Icon name="image-outline" size={18} color={X_BLUE} C={C} />
                <Text style={{ color: X_BLUE, fontWeight: '700' }}>
                  {communityComposeMedia ? 'Change media' : 'Add photo or video'}
                </Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </Modal>
      </View>
    );
  };


  // ========== CREATOR EARNINGS PROGRAM SCREENS ==========
  const [creatorEligibility, setCreatorEligibility] = useState(null);
  const [creatorHubLoading, setCreatorHubLoading] = useState(false);
  const [walletBalances, setWalletBalances] = useState(null);
  const [earningsHistory, setEarningsHistory] = useState([]);
  const [payoutMethods, setPayoutMethods] = useState([]);
  const [withdrawalAmount, setWithdrawalAmount] = useState('');
  const [payoutMethodForm, setPayoutMethodForm] = useState({ method: 'paypal', email: '', name: '', bank: '' });

  const loadCreatorEligibility = useCallback(async () => {
    if (!user?.id) return;
    setCreatorHubLoading(true);
    try {
      const { data, error } = await supabase.rpc('get_creator_eligibility', { p_user_id: user.id });
      if (error) {
        console.log('Eligibility error:', error.message);
        setCreatorEligibility(null);
      } else {
        setCreatorEligibility(data);
      }
    } catch (e) {
      console.log('Eligibility exception:', e?.message);
    } finally {
      setCreatorHubLoading(false);
    }
  }, [user?.id]);

  const loadWalletData = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data: bal } = await supabase.rpc('get_wallet_balances', { p_user_id: user.id });
      setWalletBalances(bal);
      const { data: methods } = await supabase
        .from('creator_payout_methods')
        .select('*')
        .eq('creator_id', user.id);
      setPayoutMethods(methods || []);
      const { data: earnings } = await supabase
        .from('creator_earnings')
        .select('*')
        .eq('creator_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      setEarningsHistory(earnings || []);
    } catch (e) {
      console.log('Wallet load error:', e?.message);
    }
  }, [user?.id]);

  const activateCreatorProgram = async () => {
    try {
      const { data, error } = await supabase.rpc('activate_creator_program');
      if (error) {
        Alert.alert('Activation failed', error.message);
        return;
      }
      if (data?.ok) {
        Alert.alert('Activated', 'You are now enrolled in the VAYPEE Creator Earnings Program.');
        loadCreatorEligibility();
      } else {
        Alert.alert('Not eligible', data?.reason || 'Requirements not met.');
      }
    } catch (e) {
      Alert.alert('Error', e?.message || 'Please try again.');
    }
  };

  const requestWithdrawal = async () => {
    const amount = parseFloat(withdrawalAmount);
    if (!amount || amount < 100) {
      Alert.alert('Minimum $100', 'Withdrawals require a minimum of $100 USD.');
      return;
    }
    const method = payoutMethods.find(m => m.is_preferred)?.payment_method || 'paypal';
    try {
      const { data, error } = await supabase.rpc('request_withdrawal', {
        p_amount: amount,
        p_method: method,
      });
      if (error) {
        Alert.alert('Withdrawal failed', error.message);
        return;
      }
      if (data?.ok) {
        Alert.alert('Requested', 'Your withdrawal request has been submitted.');
        setWithdrawalAmount('');
        loadWalletData();
      } else {
        Alert.alert('Cannot withdraw', data?.reason || 'Please check your balance and payout method.');
      }
    } catch (e) {
      Alert.alert('Error', e?.message || 'Please try again.');
    }
  };

  const renderCreatorHub = () => {
    if (creatorHubLoading && !creatorEligibility) {
      return (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 }}>
          <ActivityIndicator size="large" color={C.accent} />
          <Text style={{ color: C.muted, marginTop: 12 }}>Loading Creator Hub...</Text>
        </View>
      );
    }
    const elig = creatorEligibility || {};
    const status = elig.status || 'not_enrolled';
    const statusColor = status === 'active' ? '#22C55E' : status === 'suspended' ? '#EF4444' : status === 'eligible' ? '#3B82F6' : C.muted;
    const followersMet = (elig.followers || 0) >= (elig.minimum_followers || 500);
    const impressionsMet = (elig.qualification_impressions || 0) >= (elig.minimum_qualification_impressions || 500000);
    const proMet = !!elig.has_pro;

    return (
      <View style={{ paddingBottom: 40 }}>
        <View style={{
          height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
        }}>
          <TouchableOpacity onPress={() => setScreen('Home')} hitSlop={10} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' }}>
            <Icon name="close" size={20} color={C.text} C={C} />
          </TouchableOpacity>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: '800' }}>Creator Hub</Text>
          <View style={{ width: 36 }} />
        </View>

        <View style={{ paddingHorizontal: 20, paddingTop: 22 }}>
          <Text style={{ color: C.text, fontSize: 26, fontWeight: '900', letterSpacing: -0.5 }}>VAYPEE Creator Earnings</Text>
          <Text style={{ color: C.muted, fontSize: 14, marginTop: 6, lineHeight: 20 }}>
            Earn from verified monetization impressions after activation.
          </Text>

          <View style={{
            marginTop: 20, borderRadius: 16, borderWidth: 1, borderColor: C.border,
            backgroundColor: darkMode ? '#0F1218' : '#FFFFFF', padding: 16,
          }}>
            <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700', marginBottom: 6 }}>PROGRAM STATUS</Text>
            <Text style={{ color: statusColor, fontSize: 20, fontWeight: '900', textTransform: 'capitalize' }}>{status.replace('_', ' ')}</Text>
            {elig.activated_at ? (
              <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>
                Activated {new Date(elig.activated_at).toLocaleDateString()}
              </Text>
            ) : null}
          </View>

          <Text style={{ color: C.text, fontSize: 17, fontWeight: '800', marginTop: 28, marginBottom: 12 }}>Eligibility requirements</Text>

          {[
            { label: 'Active VAYPE Pro subscription', met: proMet, current: proMet ? 'Active' : 'Not active', required: 'Required' },
            { label: 'Verified followers (Plus/Pro)', met: followersMet, current: countLabel(elig.followers || 0), required: countLabel(elig.minimum_followers || 500) },
            { label: 'Qualification impressions (90 days)', met: impressionsMet, current: countLabel(elig.qualification_impressions || 0), required: countLabel(elig.minimum_qualification_impressions || 500000) },
          ].map((req, i) => (
            <View key={i} style={{
              marginBottom: 12, borderRadius: 14, borderWidth: 1, borderColor: C.border,
              backgroundColor: darkMode ? '#0F1218' : '#FFFFFF', padding: 14,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={{ color: C.text, fontSize: 14, fontWeight: '700', flex: 1 }}>{req.label}</Text>
                <View style={{
                  paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10,
                  backgroundColor: req.met ? 'rgba(34,197,94,0.15)' : 'rgba(239,68,68,0.12)',
                }}>
                  <Text style={{ color: req.met ? '#22C55E' : '#EF4444', fontSize: 11, fontWeight: '800' }}>
                    {req.met ? 'Met' : 'Not met'}
                  </Text>
                </View>
              </View>
              <Text style={{ color: C.muted, fontSize: 13, marginTop: 8 }}>
                {req.current} / {req.required}
              </Text>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)', marginTop: 8, overflow: 'hidden' }}>
                <View style={{
                  height: 6, borderRadius: 3,
                  width: `${Math.min(100, req.met ? 100 : 30)}%`,
                  backgroundColor: req.met ? '#22C55E' : C.accent,
                }} />
              </View>
            </View>
          ))}

          {status === 'active' ? (
            <View style={{ marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: 'rgba(34,197,94,0.12)' }}>
              <Text style={{ color: '#22C55E', fontWeight: '800', fontSize: 14 }}>You are earning</Text>
              <Text style={{ color: C.muted, fontSize: 13, marginTop: 4 }}>
                New verified impressions on posts published after activation generate earnings at $1 per 1,000,000 impressions.
              </Text>
            </View>
          ) : elig.eligible ? (
            <TouchableOpacity
              onPress={activateCreatorProgram}
              activeOpacity={0.88}
              style={{
                marginTop: 18, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center',
                backgroundColor: darkMode ? '#E7E9EA' : '#0F1419',
              }}
            >
              <Text style={{ color: darkMode ? '#0F1419' : '#FFFFFF', fontSize: 15, fontWeight: '800' }}>
                Activate Creator Earnings
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={{ marginTop: 16, padding: 14, borderRadius: 14, backgroundColor: darkMode ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)' }}>
              <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19 }}>
                Meet all three requirements above to activate. Qualification impressions accumulate even before activation and never generate earnings.
              </Text>
            </View>
          )}

          <TouchableOpacity onPress={loadCreatorEligibility} style={{ marginTop: 20, alignItems: 'center' }}>
            <Text style={{ color: C.accent, fontWeight: '700', fontSize: 14 }}>Refresh status</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderEarnings = () => {
    const elig = creatorEligibility || {};
    const rate = elig.reward_rate_per_million || 1;
    return (
      <View style={{ paddingBottom: 40 }}>
        <View style={{
          height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
        }}>
          <TouchableOpacity onPress={() => setScreen('Home')} hitSlop={10} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' }}>
            <Icon name="close" size={20} color={C.text} C={C} />
          </TouchableOpacity>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: '800' }}>Earning and payments</Text>
          <View style={{ width: 36 }} />
        </View>

        <View style={{ paddingHorizontal: 20, paddingTop: 22 }}>
          {(elig.status !== 'active' && elig.status !== 'suspended') ? (
            <View style={{ padding: 20, borderRadius: 16, borderWidth: 1, borderColor: C.border, alignItems: 'center' }}>
              <Text style={{ color: C.text, fontSize: 16, fontWeight: '800', textAlign: 'center' }}>Enrollment required</Text>
              <Text style={{ color: C.muted, fontSize: 13, marginTop: 8, textAlign: 'center', lineHeight: 19 }}>
                Join the VAYPEE Creator Earnings Program from Creator Hub to start earning.
              </Text>
              <TouchableOpacity onPress={() => setScreen('CreatorHub')} style={{ marginTop: 16, paddingHorizontal: 20, height: 40, borderRadius: 20, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#FFF', fontWeight: '800' }}>Open Creator Hub</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
                <View style={{ flex: 1, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 14, backgroundColor: darkMode ? '#0F1218' : '#FFF' }}>
                  <Text style={{ color: C.muted, fontSize: 11, fontWeight: '700' }}>REWARD RATE</Text>
                  <Text style={{ color: C.text, fontSize: 18, fontWeight: '900', marginTop: 4 }}>${rate} / 1M</Text>
                </View>
                <View style={{ flex: 1, borderRadius: 14, borderWidth: 1, borderColor: C.border, padding: 14, backgroundColor: darkMode ? '#0F1218' : '#FFF' }}>
                  <Text style={{ color: C.muted, fontSize: 11, fontWeight: '700' }}>STATUS</Text>
                  <Text style={{ color: C.text, fontSize: 18, fontWeight: '900', marginTop: 4, textTransform: 'capitalize' }}>{elig.status || '—'}</Text>
                </View>
              </View>

              <Text style={{ color: C.text, fontSize: 17, fontWeight: '800', marginBottom: 10 }}>Earnings history</Text>
              {earningsHistory.length === 0 ? (
                <Text style={{ color: C.muted, fontSize: 13 }}>No earnings recorded yet. Monetization starts after activation on new posts only.</Text>
              ) : (
                earningsHistory.map(e => (
                  <View key={e.id} style={{ paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border }}>
                    <Text style={{ color: C.text, fontWeight: '700' }}>${Number(e.earned_amount).toFixed(4)}</Text>
                    <Text style={{ color: C.muted, fontSize: 12 }}>{e.impression_count} impressions · {e.status}</Text>
                  </View>
                ))
              )}
            </>
          )}
        </View>
      </View>
    );
  };

  const renderWallet = () => {
    const bal = walletBalances || { available: 0, pending: 0, reserved: 0, total_earned: 0, total_withdrawn: 0 };
    const minW = 100;
    return (
      <View style={{ paddingBottom: 40 }}>
        <View style={{
          height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
        }}>
          <TouchableOpacity onPress={() => setScreen('Home')} hitSlop={10} style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)' }}>
            <Icon name="close" size={20} color={C.text} C={C} />
          </TouchableOpacity>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: '800' }}>Wallet</Text>
          <View style={{ width: 36 }} />
        </View>

        <View style={{ paddingHorizontal: 20, paddingTop: 22 }}>
          <View style={{
            borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 18,
            backgroundColor: darkMode ? '#0F1218' : '#FFFFFF', marginBottom: 16,
          }}>
            <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700' }}>AVAILABLE BALANCE</Text>
            <Text style={{ color: C.text, fontSize: 32, fontWeight: '900', marginTop: 4 }}>
              ${Number(bal.available || 0).toFixed(2)}
            </Text>
            <Text style={{ color: C.muted, fontSize: 12, marginTop: 8 }}>
              Total earned ${Number(bal.total_earned || 0).toFixed(2)} · Withdrawn ${Number(bal.total_withdrawn || 0).toFixed(2)}
            </Text>
          </View>

          <Text style={{ color: C.text, fontSize: 15, fontWeight: '800', marginBottom: 8 }}>Withdraw (min ${minW})</Text>
          <TextInput
            value={withdrawalAmount}
            onChangeText={setWithdrawalAmount}
            placeholder="Amount in USD"
            placeholderTextColor={C.muted}
            keyboardType="decimal-pad"
            style={{
              height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.border,
              paddingHorizontal: 14, color: C.text, backgroundColor: C.input, marginBottom: 12,
            }}
          />
          <TouchableOpacity
            onPress={requestWithdrawal}
            activeOpacity={0.88}
            style={{
              height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
              backgroundColor: darkMode ? '#E7E9EA' : '#0F1419', marginBottom: 24,
            }}
          >
            <Text style={{ color: darkMode ? '#0F1419' : '#FFF', fontWeight: '800' }}>Request withdrawal</Text>
          </TouchableOpacity>

          <Text style={{ color: C.text, fontSize: 15, fontWeight: '800', marginBottom: 10 }}>Payout methods</Text>
          <Text style={{ color: C.muted, fontSize: 13, marginBottom: 12 }}>
            Bank Transfer and PayPal only. Add and verify a method before withdrawing. Sensitive details are stored securely and shown masked.
          </Text>
          {payoutMethods.length === 0 ? (
            <Text style={{ color: C.muted, fontSize: 13 }}>No payout methods configured yet.</Text>
          ) : (
            payoutMethods.map(m => (
              <View key={m.id} style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.border, marginBottom: 8 }}>
                <Text style={{ color: C.text, fontWeight: '700' }}>{m.payment_method === 'paypal' ? 'PayPal' : 'Bank Transfer'}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }}>{m.masked_destination_details || '••••'} · {m.verification_status}</Text>
              </View>
            ))
          )}
        </View>
      </View>
    );
  };

  const renderSubscriptions = () => {
    const plusPrice = subBilling === 'year' ? '$91.70 / year' : '$8.99 / month';
    const proPrice = subBilling === 'year' ? '$203.90 / year' : '$19.99 / month';
    const plusSave = subBilling === 'year' ? 'Save 15%' : null;
    const proSave = subBilling === 'year' ? 'Save 15%' : null;

    const plusFeatures = [
      'Verified Plus badge',
      'Edit published posts',
      'Longer posts',
      'Bookmark collections',
      'Access to Long Reads',
      'Exclusive profile customization',
    ];
    const proFeatures = [
      'Everything in Plus',
      'Pro subscriber badge',
      'Ad-free experience',
      'Advanced creator analytics',
      'Audience insights',
      'Profile promotion tools',
      'Creator scheduling tools',
      'Custom profile themes',
      'Early access to new features',
      'Priority creator support',
    ];

    const cardBorder = darkMode ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
    const softLine = darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
    const mutedSoft = darkMode ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.48)';

    const PlanCard = ({ id, title, price, saveLabel, features, accent }) => {
      const selected = selectedPlan === id;
      return (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => setSelectedPlan(id)}
          style={{
            borderRadius: 18,
            borderWidth: selected ? 2 : 1,
            borderColor: selected ? (accent || C.text) : cardBorder,
            backgroundColor: darkMode ? '#0F1218' : '#FFFFFF',
            padding: 18,
            marginBottom: 14,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={{ color: C.text, fontSize: 20, fontWeight: '800', letterSpacing: -0.3 }}>
              {title}
            </Text>
            <View style={{
              width: 22, height: 22, borderRadius: 11,
              borderWidth: selected ? 0 : 1.5,
              borderColor: darkMode ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.25)',
              backgroundColor: selected ? (accent || C.text) : 'transparent',
              alignItems: 'center', justifyContent: 'center',
            }}>
              {selected ? <Icon name="checkmark" size={14} color={darkMode && !accent ? '#0B0E15' : '#FFFFFF'} C={C} /> : null}
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 14 }}>
            <Text style={{ color: C.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.4 }}>
              {price}
            </Text>
            {saveLabel ? (
              <View style={{
                paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8,
                backgroundColor: darkMode ? 'rgba(34,197,94,0.15)' : 'rgba(22,163,74,0.12)',
              }}>
                <Text style={{ color: darkMode ? '#4ADE80' : '#15803D', fontSize: 11, fontWeight: '800' }}>
                  {saveLabel}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={{ height: 1, backgroundColor: softLine, marginBottom: 12 }} />

          {features.map((f, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
              <Icon name="checkmark" size={16} color={C.text} C={C} />
              <Text style={{ color: C.text, fontSize: 14, lineHeight: 20, flex: 1, fontWeight: '500' }}>
                {f}
              </Text>
            </View>
          ))}
        </TouchableOpacity>
      );
    };

    return (
      <View style={{ paddingBottom: 40 }}>
        {/* Header with close */}
        <View style={{
          height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: softLine,
        }}>
          <TouchableOpacity
            onPress={() => setScreen('Home')}
            hitSlop={10}
            style={{
              width: 36, height: 36, borderRadius: 18,
              alignItems: 'center', justifyContent: 'center',
              backgroundColor: darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
            }}
            accessibilityLabel="Close subscriptions"
          >
            <Icon name="close" size={20} color={C.text} C={C} />
          </TouchableOpacity>
          <Text style={{ color: C.text, fontSize: 16, fontWeight: '800' }}>Subscriptions</Text>
          <View style={{ width: 36 }} />
        </View>

        <View style={{ paddingHorizontal: 20, paddingTop: 22 }}>
          <Text style={{
            color: C.text, fontSize: 28, fontWeight: '900', letterSpacing: -0.6, lineHeight: 34,
          }}>
            The Ultimate VAYPE Experience
          </Text>
          <Text style={{
            color: mutedSoft, fontSize: 15, lineHeight: 22, marginTop: 10, marginBottom: 22,
          }}>
            Unlock more. Do more. Experience VAYPE without limits.
          </Text>

          {/* Billing toggle */}
          <View style={{
            flexDirection: 'row', alignSelf: 'center',
            backgroundColor: darkMode ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)',
            borderRadius: 999, padding: 4, marginBottom: 20,
          }}>
            {[
              { id: 'month', label: 'Monthly' },
              { id: 'year', label: 'Yearly' },
            ].map(opt => {
              const on = subBilling === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  onPress={() => setSubBilling(opt.id)}
                  style={{
                    paddingHorizontal: 22, paddingVertical: 10, borderRadius: 999,
                    backgroundColor: on ? (darkMode ? '#E7E9EA' : '#0F1419') : 'transparent',
                  }}
                >
                  <Text style={{
                    color: on
                      ? (darkMode ? '#0F1419' : '#FFFFFF')
                      : mutedSoft,
                    fontWeight: '800', fontSize: 13,
                  }}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <PlanCard
            id="plus"
            title="VAYPE Plus"
            price={plusPrice}
            saveLabel={plusSave}
            features={plusFeatures}
            accent={X_BLUE}
          />
          <PlanCard
            id="pro"
            title="VAYPE Pro"
            price={proPrice}
            saveLabel={proSave}
            features={proFeatures}
            accent={C.accent}
          />

          <TouchableOpacity
            activeOpacity={0.88}
            onPress={() => {
              const plan = selectedPlan === 'pro' ? 'VAYPE Pro' : 'VAYPE Plus';
              const price = selectedPlan === 'pro' ? proPrice : plusPrice;
              Alert.alert(
                'Subscribe',
                `${plan} — ${price}\n\nPayment checkout will be available soon.`,
              );
            }}
            style={{
              height: 50, borderRadius: 999, alignItems: 'center', justifyContent: 'center',
              backgroundColor: darkMode ? '#E7E9EA' : '#0F1419',
              marginTop: 4, marginBottom: 18,
            }}
          >
            <Text style={{
              color: darkMode ? '#0F1419' : '#FFFFFF',
              fontSize: 15, fontWeight: '800',
            }}>
              Subscribe to {selectedPlan === 'pro' ? 'Pro' : 'Plus'}
            </Text>
          </TouchableOpacity>

          <Text style={{
            color: mutedSoft, fontSize: 12, lineHeight: 18, textAlign: 'center',
            paddingHorizontal: 6, paddingBottom: 12,
          }}>
            By subscribing, you agree to the Subscription Terms. Your subscription will automatically renew at the selected price and billing period unless canceled at least 24 hours before the renewal date.
          </Text>
        </View>
      </View>
    );
  };

  const renderSettings = () => (
    <View style={styles.settingsPage}>
      <View style={[styles.settingsHeader, { borderBottomColor: C.border }]}>
        <TouchableOpacity onPress={() => setScreen('Profile')} style={styles.settingsBack}>
          <Icon name="arrow-back" size={22} color={C.text} C={C} />
        </TouchableOpacity>
        <Text style={[styles.settingsTitle, { color: C.text }]}>Settings</Text>
        <View style={{ width: 38 }} />
      </View>

      <Text style={[styles.settingsSectionTitle, { color: C.text }]}>Account</Text>
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Signed-in email</Text>
      <View style={[styles.settingsEmailBox, { backgroundColor: C.input, borderColor: C.border }]}>
        <Icon name="mail-outline" size={18} color={C.muted} C={C} />
        <Text style={[styles.settingsEmailText, { color: C.text }]}>
          {user?.email || 'No email available'}
        </Text>
      </View>

      <Text style={[styles.settingsSectionTitle, { color: C.text }]}>
        Profile information
      </Text>
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Display name</Text>
      <TextInput
        value={settingsName}
        onChangeText={setSettingsName}
        placeholder="Your display name"
        placeholderTextColor={C.muted}
        maxLength={40}
        style={[
          styles.settingsInput,
          { backgroundColor: C.input, color: C.text, borderColor: C.border },
        ]}
      />

      <Text style={[styles.settingsLabel, { color: C.muted }]}>Username / handle</Text>
      <View style={[styles.settingsHandleRow, { backgroundColor: C.input, borderColor: C.border }]}>
        <Text style={[styles.settingsAt, { color: C.muted }]}>@</Text>
        <TextInput
          value={settingsHandle}
          onChangeText={value => setSettingsHandle(value.replace(/^@+/, '').toLowerCase())}
          placeholder="yourhandle"
          placeholderTextColor={C.muted}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
          style={[styles.settingsHandleInput, { color: C.text }]}
        />
        {checkingHandle && (
          <ActivityIndicator size="small" color={C.accent} style={{ marginLeft: 8 }} />
        )}
      </View>

      {handleAvailability === 'available' && (
        <Text style={styles.handleAvailable}>✓ Username available</Text>
      )}
      {handleAvailability === 'taken' && (
        <Text style={styles.handleTaken}>
          ✕ This username is already taken. Try another one.
        </Text>
      )}
      {handleAvailability === 'error' && (
        <Text style={[styles.settingsHint, { color: C.muted }]}>
          Could not check username availability. Please try again.
        </Text>
      )}
      <Text style={[styles.settingsHint, { color: C.muted }]}>
        3–20 characters. Use lowercase letters, numbers, and underscores. Handles must be unique.
      </Text>

      <Text style={[styles.settingsLabel, { color: C.muted }]}>Bio</Text>
      <TextInput
        value={settingsBio}
        onChangeText={setSettingsBio}
        placeholder="Tell people about yourself..."
        placeholderTextColor={C.muted}
        multiline
        maxLength={160}
        style={[
          styles.settingsInput,
          styles.settingsBioInput,
          { backgroundColor: C.input, color: C.text, borderColor: C.border },
        ]}
      />
      <Text style={[styles.settingsHint, { color: C.muted }]}>
        {settingsBio.length}/160
      </Text>

      <Text style={[styles.settingsSectionTitle, { color: C.text }]}>
        Profile details
      </Text>
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Location</Text>
      <TextInput
        value={settingsLocation}
        onChangeText={setSettingsLocation}
        placeholder="City, Country"
        placeholderTextColor={C.muted}
        style={[styles.settingsInput, { color: C.text, borderColor: C.border, backgroundColor: C.input }]}
      />
      <TouchableOpacity
        style={styles.locationPrivacyRow}
        onPress={() => setSettingsLocationVisible(value => !value)}
        activeOpacity={0.75}
      >
        <View style={{ flex: 1 }}>
          <Text style={[styles.settingsLabel, { color: C.text, marginTop: 0 }]}>Show location on profile</Text>
          <Text style={[styles.settingsHint, { color: C.muted }]}>Turn this off to hide your location from other users.</Text>
        </View>
        <View style={[styles.locationPrivacySwitch, { backgroundColor: settingsLocationVisible ? C.accent : C.border }]}>
          <View style={[styles.locationPrivacyKnob, { alignSelf: settingsLocationVisible ? 'flex-end' : 'flex-start' }]} />
        </View>
      </TouchableOpacity>
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Website</Text>
      <TextInput
        value={settingsWebsite}
        onChangeText={setSettingsWebsite}
        placeholder="https://yoursite.com"
        placeholderTextColor={C.muted}
        autoCapitalize="none"
        style={[styles.settingsInput, { color: C.text, borderColor: C.border, backgroundColor: C.input }]}
      />
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Birth date</Text>
      <TextInput
        value={settingsBirthDate}
        onChangeText={setSettingsBirthDate}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={C.muted}
        style={[styles.settingsInput, { color: C.text, borderColor: C.border, backgroundColor: C.input }]}
      />
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Work</Text>
      <TextInput
        value={settingsWork}
        onChangeText={setSettingsWork}
        placeholder="Company or role"
        placeholderTextColor={C.muted}
        style={[styles.settingsInput, { color: C.text, borderColor: C.border, backgroundColor: C.input }]}
      />

      <Text style={[styles.settingsSectionTitle, { color: C.text }]}>
        Account information
      </Text>
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Email (sign-in)</Text>
      <View style={[styles.settingsEmailBox, { borderColor: C.border, backgroundColor: C.input }]}>
        <Icon name="mail-outline" size={18} color={C.muted} C={C} />
        <Text style={[styles.settingsEmailText, { color: C.muted }]}>{user?.email || '—'}</Text>
      </View>
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Phone</Text>
      <TextInput
        value={settingsPhone}
        onChangeText={setSettingsPhone}
        placeholder="+1 555 000 0000"
        placeholderTextColor={C.muted}
        keyboardType="phone-pad"
        style={[styles.settingsInput, { color: C.text, borderColor: C.border, backgroundColor: C.input }]}
      />
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Contact email</Text>
      <TextInput
        value={settingsContactEmail}
        onChangeText={setSettingsContactEmail}
        placeholder="public@email.com"
        placeholderTextColor={C.muted}
        autoCapitalize="none"
        keyboardType="email-address"
        style={[styles.settingsInput, { color: C.text, borderColor: C.border, backgroundColor: C.input }]}
      />
      <Text style={[styles.settingsLabel, { color: C.muted }]}>Contact note</Text>
      <TextInput
        value={settingsContactNote}
        onChangeText={setSettingsContactNote}
        placeholder="Hours, preferred contact method…"
        placeholderTextColor={C.muted}
        multiline
        style={[styles.settingsInput, styles.settingsBioInput, { color: C.text, borderColor: C.border, backgroundColor: C.input }]}
      />
      <Text style={[styles.settingsHint, { color: C.muted }]}>
        Contact on your profile uses phone, contact email, and this note.
      </Text>

      <Text style={[styles.settingsSectionTitle, { color: C.text }]}>
        Profile appearance
      </Text>
      <View style={styles.settingsPhotoRow}>
        <View style={styles.settingsPhotoPreview}>
          <Avatar name={settingsName || 'VAYPE User'} size={54} C={C} uri={profile?.avatar_url} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingsPhotoTitle, { color: C.text }]}>
              Profile picture
            </Text>
            <Text style={[styles.settingsHint, { color: C.muted }]}>Square image</Text>
          </View>
        </View>
        <TouchableOpacity
          style={[styles.settingsPhotoButton, { borderColor: C.border }]}
          onPress={() => pickAndUploadImage('avatar')}
          disabled={Boolean(uploadingImage)}
        >
          {uploadingImage === 'avatar'
            ? <ActivityIndicator color={C.accent} size="small" />
            : <Text style={[styles.settingsPhotoButtonText, { color: C.text }]}>Change</Text>}
        </TouchableOpacity>
      </View>

      <View style={styles.settingsPhotoRow}>
        <View style={styles.settingsPhotoPreview}>
          {profile?.cover_url
            ? <Image
                key={profile.cover_url}
                source={{ uri: profile.cover_url }}
                style={styles.settingsCoverPreview}
                resizeMode="cover"
              />
            : (
              <View style={styles.settingsCoverPlaceholder}>
                <Icon name="image-outline" size={22} color="#C9BEFF" C={C} />
              </View>
            )}
          <View style={{ flex: 1 }}>
            <Text style={[styles.settingsPhotoTitle, { color: C.text }]}>Cover photo</Text>
            <Text style={[styles.settingsHint, { color: C.muted }]}>Wide image</Text>
          </View>
        </View>
        <TouchableOpacity
          style={[styles.settingsPhotoButton, { borderColor: C.border }]}
          onPress={() => pickAndUploadImage('cover')}
          disabled={Boolean(uploadingImage)}
        >
          {uploadingImage === 'cover'
            ? <ActivityIndicator color={C.accent} size="small" />
            : <Text style={[styles.settingsPhotoButtonText, { color: C.text }]}>Change</Text>}
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[styles.settingsSaveButton, { backgroundColor: C.accent }]}
        onPress={saveSettings}
        disabled={savingSettings}
      >
        {savingSettings
          ? <ActivityIndicator color="#FFFFFF" />
          : <Text style={styles.settingsSaveText}>Save changes</Text>}
      </TouchableOpacity>
    </View>
  );

  const MenuRow = ({ icon, label, onPress, danger, last }) => (
    <TouchableOpacity
      style={[styles.menuRow, last && styles.menuRowLast, { borderBottomColor: C.border }]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <Icon name={icon} size={20} color={danger ? '#F4212E' : C.text} C={C} />
      <Text style={[styles.menuRowText, { color: danger ? '#F4212E' : C.text }]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  const renderPostMenu = () => {
    if (!menuPost) return null;
    const own = isOwnPost(menuPost);
    const isPureRepost = Boolean(menuPost.repost_of_id && !(menuPost.content || '').trim());
    const target = menuPost.originalPost || menuPost;
    const authorId = target.user_id;
    const handle = target.author?.username || menuPost.author?.username || 'user';
    const pinned = profile?.pinned_post_id === target.id;
    const following = followingIds.includes(authorId);
    const sheetBg = darkMode ? 'rgba(28,28,30,0.96)' : 'rgba(255,255,255,0.96)';

    // Engagements panel (in-sheet, no Alert)
    if (menuConfirm === 'engagements') {
      const author = target.author || menuPost.author || {};
      const name = author.display_name || author.username || 'User';
      const uname = author.username || 'user';
      const content = target.content || '';
      const created = target.created_at
        ? new Date(target.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
        : '';
      const likes = engagementStats.likes || 0;
      const replies = engagementStats.replies || 0;
      const reposts = engagementStats.reposts || 0;
      const impressions = engagementStats.impressions || 0;
      const linkClicks = engagementStats.linkClicks || 0;
      const totalEngagements = likes + replies + reposts;
      const activityBg = darkMode ? '#000000' : '#FFFFFF';
      const cardBg = darkMode ? '#16181C' : '#F7F9F9';
      const cardBorder = darkMode ? '#2F3336' : '#EFF3F4';
      const muted = darkMode ? '#71767B' : '#536471';
      const primary = darkMode ? '#E7E9EA' : '#0F1419';

      return (
        <Modal visible animationType="slide" onRequestClose={closePostMenu}>
          <SafeAreaView style={{ flex: 1, backgroundColor: activityBg }}>
            <View style={[styles.activityHeader, { borderBottomColor: cardBorder }]}>
              <TouchableOpacity
                onPress={closePostMenu}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                style={styles.activityCloseBtn}
              >
                <Icon name="close" size={24} color={primary} C={C} />
              </TouchableOpacity>
              <Text style={[styles.activityTitle, { color: primary }]}>Post activity</Text>
              <View style={{ width: 40 }} />
            </View>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 }}
            >
              <View style={[styles.activityPostCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <Avatar name={name} size={36} C={C} uri={author.avatar_url} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: primary, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>
                      {name}{' '}
                      <Text style={{ color: muted, fontWeight: '400' }}>@{uname}</Text>
                      {created ? (
                        <Text style={{ color: muted, fontWeight: '400' }}> · {created}</Text>
                      ) : null}
                    </Text>
                  </View>
                </View>
                <Text style={{ color: primary, fontSize: 15, lineHeight: 21 }} numberOfLines={4}>
                  {content || ' '}
                </Text>
              </View>

              <View style={[styles.activityMetricRow, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <View style={styles.activityMetricItem}>
                  <Icon name="heart-outline" size={22} color={muted} C={C} />
                  <Text style={[styles.activityMetricCount, { color: primary }]}>{likes}</Text>
                </View>
                <View style={styles.activityMetricItem}>
                  <Icon name="repeat-outline" size={22} color={muted} C={C} />
                  <Text style={[styles.activityMetricCount, { color: primary }]}>{reposts}</Text>
                </View>
                <View style={styles.activityMetricItem}>
                  <Icon name="chatbubble-outline" size={20} color={muted} C={C} />
                  <Text style={[styles.activityMetricCount, { color: primary }]}>{replies}</Text>
                </View>
              </View>

              {engagementStats.loading ? (
                <ActivityIndicator color={X_BLUE} style={{ marginTop: 28 }} />
              ) : (
                <>
                  <View style={styles.activityStatBlock}>
                    <Text style={[styles.activityStatLabel, { color: muted }]}>Impressions</Text>
                    <Text style={[styles.activityStatValue, { color: primary }]}>{impressions}</Text>
                  </View>

                  <View style={styles.activityStatGrid}>
                    <View style={styles.activityStatCell}>
                      <Text style={[styles.activityStatLabel, { color: muted }]}>Engagements</Text>
                      <Text style={[styles.activityStatValueSm, { color: primary }]}>{totalEngagements}</Text>
                    </View>
                    <View style={styles.activityStatCell}>
                      <Text style={[styles.activityStatLabel, { color: muted }]}>Detail expands</Text>
                      <Text style={[styles.activityStatValueSm, { color: primary }]}>{replies > 0 ? replies : 0}</Text>
                    </View>
                    <View style={styles.activityStatCell}>
                      <Text style={[styles.activityStatLabel, { color: muted }]}>Link clicks</Text>
                      <Text style={[styles.activityStatValueSm, { color: primary }]}>{linkClicks}</Text>
                    </View>
                  </View>
                </>
              )}
            </ScrollView>
          </SafeAreaView>
        </Modal>
      );
    }

    // Report reasons sheet
    if (reportVisible) {
      const reasons = [
        { id: 'spam', label: 'Spam' },
        { id: 'abuse', label: 'Abusive or harmful' },
        { id: 'misleading', label: 'Misleading or scam' },
        { id: 'sensitive', label: 'Sensitive or violent content' },
        { id: 'impersonation', label: 'Impersonation' },
        { id: 'other', label: 'Something else' },
      ];
      return (
        <Modal visible transparent animationType="slide" onRequestClose={closePostMenu}>
          <Pressable style={styles.menuBackdrop} onPress={closePostMenu}>
            <Pressable style={[styles.menuSheet, { backgroundColor: darkMode ? 'rgba(28,28,30,0.94)' : 'rgba(255,255,255,0.94)' }]} onPress={() => {}}>
              <View style={styles.menuHandle} />
              <Text style={[styles.menuTitle, { color: C.text }]}>Report post</Text>
              {reasons.map((r, i) => (
                <MenuRow
                  key={r.id}
                  icon="flag-outline"
                  label={r.label}
                  onPress={() => reportPost(menuPost, r.id)}
                  last={i === reasons.length - 1}
                />
              ))}
              <TouchableOpacity style={styles.menuCancel} onPress={closePostMenu}>
                <Text style={[styles.menuCancelText, { color: C.text }]}>Cancel</Text>
              </TouchableOpacity>
            </Pressable>
          </Pressable>
        </Modal>
      );
    }

    // Who can reply sheet
    if (replyPermVisible) {
      const options = [
        { id: 'everyone', label: 'Everyone', icon: 'globe-outline' },
        { id: 'following', label: 'People you follow', icon: 'people-outline' },
        { id: 'none', label: 'Only you', icon: 'lock-closed-outline' },
      ];
      const currentPerm = (menuPost?.originalPost || menuPost)?.reply_permission || 'everyone';
      return (
        <Modal visible transparent animationType="slide" onRequestClose={closePostMenu}>
          <Pressable style={styles.menuBackdrop} onPress={closePostMenu}>
            <Pressable style={[styles.menuSheet, { backgroundColor: darkMode ? 'rgba(28,28,30,0.96)' : 'rgba(255,255,255,0.96)' }]} onPress={() => {}}>
              <View style={styles.menuHandle} />
              <Text style={[styles.menuTitle, { color: C.text }]}>Who can reply?</Text>
              {options.map((o, i) => {
                const selected = currentPerm === o.id;
                return (
                  <TouchableOpacity
                    key={o.id}
                    style={[styles.menuRow, i === options.length - 1 && styles.menuRowLast, { borderBottomColor: C.border }]}
                    onPress={() => setWhoCanReply(menuPost, o.id)}
                    activeOpacity={0.7}
                  >
                    <Icon name={o.icon} size={20} color={C.text} C={C} />
                    <Text style={[styles.menuRowText, { color: C.text }]}>{o.label}</Text>
                    {selected && <Icon name="checkmark-circle" size={22} color={X_BLUE} C={C} />}
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity style={styles.menuCancel} onPress={closePostMenu}>
                <Text style={[styles.menuCancelText, { color: C.text }]}>Cancel</Text>
              </TouchableOpacity>
            </Pressable>
          </Pressable>
        </Modal>
      );
    }

    return (
      <Modal visible={menuVisible} transparent animationType="slide" onRequestClose={closePostMenu}>
        <Pressable style={styles.menuBackdrop} onPress={closePostMenu}>
          <Pressable style={[styles.menuSheet, { backgroundColor: darkMode ? 'rgba(28,28,30,0.94)' : 'rgba(255,255,255,0.94)' }]} onPress={() => {}}>
            <View style={styles.menuHandle} />

            {own ? (
              <>
                {isPureRepost && (
                  <MenuRow
                    icon="repeat-outline"
                    label="Remove repost"
                    danger
                    onPress={() => removeOwnRepost(menuPost)}
                  />
                )}
                <MenuRow
                  icon="eye-outline"
                  label="View post"
                  onPress={() => { closePostMenu(); openDiscussion(target); }}
                />
                <MenuRow
                  icon={pinned ? 'pin' : 'pin-outline'}
                  label={pinned ? 'Unpin from profile' : 'Pin to your profile'}
                  onPress={() => pinPost(menuPost)}
                />
                <MenuRow
                  icon="stats-chart-outline"
                  label="View post engagements"
                  onPress={() => viewEngagements(menuPost)}
                />
                <MenuRow
                  icon="chatbubbles-outline"
                  label="Change who can reply"
                  onPress={() => setReplyPermVisible(true)}
                />
                <MenuRow
                  icon="chatbox-ellipses-outline"
                  label="Quote"
                  onPress={() => openQuoteComposer(menuPost)}
                />
                <MenuRow
                  icon="link-outline"
                  label="Copy link"
                  onPress={() => copyPostLink(menuPost)}
                />
                <MenuRow
                  icon="share-outline"
                  label="Share via…"
                  onPress={() => { closePostMenu(); sharePost(menuPost); }}
                />
                {!isPureRepost && <MenuRow
                  icon="create-outline"
                  label="Edit"
                  onPress={() => openEditPost(menuPost)}
                />}
                <MenuRow
                  icon={menuPost.bookmarked ? 'bookmark' : 'bookmark-outline'}
                  label={menuPost.bookmarked ? 'Remove bookmark' : 'Bookmark'}
                  onPress={() => { toggleBookmark(menuPost); closePostMenu(); }}
                />
                {!isPureRepost && <MenuRow
                  icon="trash-outline"
                  label="Delete"
                  danger
                  last
                  onPress={() => deletePost(menuPost)}
                />}
              </>
            ) : (
              <>
                <MenuRow
                  icon="eye-off-outline"
                  label="Not interested in this post"
                  onPress={() => notInterestedInPost(menuPost)}
                />
                {following && (
                  <MenuRow
                    icon="person-remove-outline"
                    label={`Unfollow @${handle}`}
                    onPress={() => { toggleFollow(authorId); closePostMenu(); }}
                  />
                )}
                <MenuRow
                  icon="volume-mute-outline"
                  label={`Mute @${handle}`}
                  onPress={() => muteUser(menuPost)}
                />
                <MenuRow
                  icon="hand-left-outline"
                  label={`Block @${handle}`}
                  danger
                  onPress={() => blockUser(menuPost)}
                />
                <MenuRow
                  icon="flag-outline"
                  label="Report post"
                  danger
                  onPress={() => setReportVisible(true)}
                />
                <MenuRow
                  icon="chatbox-ellipses-outline"
                  label="Quote"
                  onPress={() => openQuoteComposer(menuPost)}
                />
                <MenuRow
                  icon="link-outline"
                  label="Copy link"
                  onPress={() => copyPostLink(menuPost)}
                />
                <MenuRow
                  icon="share-outline"
                  label="Share via…"
                  onPress={() => { closePostMenu(); sharePost(menuPost); }}
                />
                <MenuRow
                  icon={menuPost.bookmarked ? 'bookmark' : 'bookmark-outline'}
                  label={menuPost.bookmarked ? 'Remove bookmark' : 'Bookmark'}
                  last
                  onPress={() => { toggleBookmark(menuPost); closePostMenu(); }}
                />
              </>
            )}

            <TouchableOpacity style={styles.menuCancel} onPress={closePostMenu}>
              <Text style={[styles.menuCancelText, { color: C.text }]}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    );
  };

  const renderContactModal = () => (
    <Modal visible={contactVisible} transparent animationType="fade" onRequestClose={() => setContactVisible(false)}>
      <Pressable style={styles.menuBackdrop} onPress={() => setContactVisible(false)}>
        <Pressable style={[styles.menuSheet, { backgroundColor: C.surface }]} onPress={() => {}}>
          <View style={styles.menuHandle} />
          <Text style={[styles.menuTitle, { color: C.text }]}>Contact</Text>
          {!!(profile?.contact_email || user?.email) && (
            <MenuRow
              icon="mail-outline"
              label={profile?.contact_email || user?.email}
              onPress={() => Linking.openURL(`mailto:${profile?.contact_email || user?.email}`).catch(() => Alert.alert('Unable to open email'))}
            />
          )}
          {!!profile?.phone && (
            <MenuRow
              icon="call-outline"
              label={profile.phone}
              onPress={() => Linking.openURL(`tel:${profile.phone}`).catch(() => Alert.alert('Unable to open phone'))}
            />
          )}
          {!!profile?.contact_note && <Text style={[styles.contactNote, { color: C.muted }]}>{profile.contact_note}</Text>}
          <TouchableOpacity style={styles.menuCancel} onPress={() => setContactVisible(false)}>
            <Text style={[styles.menuCancelText, { color: C.text }]}>Close</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );

  const renderEditModal = () => (
    <Modal visible={editVisible} transparent animationType="slide" onRequestClose={() => setEditVisible(false)}>
      <KeyboardAvoidingView
        style={styles.editModalWrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.editModalCard, { backgroundColor: C.surface }]}>
          <View style={styles.editModalHeader}>
            <TouchableOpacity onPress={() => setEditVisible(false)}>
              <Text style={{ color: C.muted, fontWeight: '700' }}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[styles.editModalTitle, { color: C.text }]}>Edit post</Text>
            <TouchableOpacity onPress={saveEditPost} disabled={editSaving}>
              {editSaving
                ? <ActivityIndicator size="small" color={C.accent} />
                : <Text style={{ color: C.accent, fontWeight: '800' }}>Save</Text>}
            </TouchableOpacity>
          </View>
          <TextInput
            value={editText}
            onChangeText={setEditText}
            multiline
            maxLength={500}
            autoFocus
            placeholder="What's happening?"
            placeholderTextColor={C.muted}
            style={[styles.editModalInput, { color: C.text }]}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );



  useEffect(() => {
    dailyVaypeIndexRef.current = dailyVaypeIndex;
    dailyVaypeFeedLenRef.current = dailyVaypeFeed.length;
  }, [dailyVaypeIndex, dailyVaypeFeed.length]);


  const dailyVaypePanResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => {
        const dy = g.dy;
        const idx = dailyVaypeIndexRef.current;
        const len = dailyVaypeFeedLenRef.current;
        if (dy < -40 && idx < len - 1) {
          // swipe up → next
          setDailyVaypeIndex(idx + 1);
        } else if (dy > 40 && idx > 0) {
          // swipe down → previous
          setDailyVaypeIndex(idx - 1);
        }
      },
    })
  ).current;

  // ========== DAILY VAYPE RENDER ==========
  const renderDailyVaypeCreate = () => (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{
        height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
      }}>
        <TouchableOpacity onPress={() => { setDailyVaypeMode(null); setScreen('Profile'); }} hitSlop={12}>
          <Text style={{ color: C.muted, fontWeight: '700', fontSize: 15 }}>Cancel</Text>
        </TouchableOpacity>
        <Text style={{ color: C.text, fontWeight: '800', fontSize: 16 }}>
          {myTodayVaype ? 'Today\'s VAYPE' : 'New Daily VAYPE'}
        </Text>
        {!myTodayVaype ? (
          <TouchableOpacity
            onPress={publishDailyVaype}
            disabled={publishingDailyVaype || !dailyVaypeMedia || !dailyVaypeCaption.trim() || !dailyVaypeCategory}
            style={{
              backgroundColor: (!dailyVaypeMedia || !dailyVaypeCaption.trim() || !dailyVaypeCategory) ? C.border : C.accent,
              paddingHorizontal: 16, paddingVertical: 8, borderRadius: 18, minWidth: 78, alignItems: 'center',
            }}
          >
            {publishingDailyVaype
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>Publish</Text>}
          </TouchableOpacity>
        ) : (
          <View style={{ width: 78 }} />
        )}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
        {myTodayVaype ? (
          <View>
            <View style={{
              padding: 14, borderRadius: 14, backgroundColor: 'rgba(112,92,246,0.10)',
              borderWidth: 1, borderColor: 'rgba(112,92,246,0.25)', marginBottom: 16,
            }}>
              <Text style={{ color: C.accent, fontWeight: '800', fontSize: 14 }}>Already published today</Text>
              <Text style={{ color: C.muted, fontSize: 12, marginTop: 4, lineHeight: 18 }}>
                You can publish again after 00:00 UTC. Here is your Daily VAYPE for today.
              </Text>
            </View>
            {myTodayVaype.media_url ? (
              myTodayVaype.media_type === 'video' ? (
                <PostVideo uri={myTodayVaype.media_url} style={{ width: '100%', height: 260, borderRadius: 14 }} muted autoPlay contentFit="cover" />
              ) : (
                <Image source={{ uri: myTodayVaype.media_url }} style={{ width: '100%', height: 260, borderRadius: 14 }} resizeMode="cover" />
              )
            ) : null}
            <Text style={{ color: C.accent, fontWeight: '700', fontSize: 12, marginTop: 12 }}>{myTodayVaype.category}</Text>
            <Text style={{ color: C.text, fontSize: 16, lineHeight: 22, marginTop: 6 }}>{myTodayVaype.caption}</Text>
            <TouchableOpacity
              style={{ marginTop: 24, alignItems: 'center', paddingVertical: 12 }}
              onPress={() => { setDailyVaypeMode(null); setScreen('Profile'); setProfileTab('VAYPE'); }}
            >
              <Text style={{ color: C.accent, fontWeight: '700' }}>View in profile →</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
        <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19, marginBottom: 16 }}>
          One visual moment per UTC day. Photo or video + caption + category required. Publishing resets at 00:00 UTC.
        </Text>

        <TouchableOpacity
          onPress={pickDailyVaypeMedia}
          activeOpacity={0.9}
          style={{
            height: 260, borderRadius: 16, backgroundColor: C.input,
            alignItems: 'center', justifyContent: 'center', marginBottom: 16, overflow: 'hidden',
            borderWidth: 1, borderColor: C.border,
          }}
        >
          {dailyVaypeMedia ? (
            <>
              {dailyVaypeMedia.type === 'video' ? (
                <PostVideo uri={dailyVaypeMedia.uri} style={{ width: '100%', height: '100%' }} muted autoPlay contentFit="cover" />
              ) : (
                <Image source={{ uri: dailyVaypeMedia.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              )}
              <TouchableOpacity
                onPress={() => setDailyVaypeMedia(null)}
                style={{
                  position: 'absolute', top: 12, right: 12, width: 32, height: 32, borderRadius: 16,
                  backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <Icon name="close" size={18} color="#fff" C={C} />
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={{
                width: 56, height: 56, borderRadius: 18, backgroundColor: 'rgba(112,92,246,0.15)',
                alignItems: 'center', justifyContent: 'center', marginBottom: 10,
              }}>
                <Icon name="images-outline" size={28} color={C.accent} C={C} />
              </View>
              <Text style={{ color: C.text, fontWeight: '700', fontSize: 15 }}>Add photo or video</Text>
              <Text style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>Tap to choose from library</Text>
            </>
          )}
        </TouchableOpacity>

        <TextInput
          value={dailyVaypeCaption}
          onChangeText={setDailyVaypeCaption}
          placeholder="What's your VAYPE for today?"
          placeholderTextColor={C.muted}
          multiline
          maxLength={500}
          style={{
            minHeight: 90, color: C.text, fontSize: 16, lineHeight: 22, marginBottom: 6,
            borderWidth: 1, borderColor: C.border, borderRadius: 14, padding: 14,
            backgroundColor: C.input, textAlignVertical: 'top',
          }}
        />
        <Text style={{ color: C.muted, fontSize: 11, alignSelf: 'flex-end', marginBottom: 18 }}>
          {dailyVaypeCaption.length}/500
        </Text>

        <Text style={{ color: C.text, fontWeight: '800', fontSize: 14, marginBottom: 10 }}>Category</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {MAIN_CATEGORIES.map(cat => (
            <TouchableOpacity
              key={cat}
              onPress={() => { setDailyVaypeCategory(cat); setShowMoreCategories(false); }}
              style={{
                paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, marginRight: 8,
                backgroundColor: dailyVaypeCategory === cat ? C.accent : C.input,
                borderWidth: 1, borderColor: dailyVaypeCategory === cat ? C.accent : C.border,
              }}
            >
              <Text style={{
                color: dailyVaypeCategory === cat ? '#fff' : C.text, fontWeight: '700', fontSize: 13,
              }}>{cat}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            onPress={() => setShowMoreCategories(s => !s)}
            style={{
              paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18,
              backgroundColor: C.input, borderWidth: 1, borderColor: C.border,
            }}
          >
            <Text style={{ color: C.accent, fontWeight: '700', fontSize: 13 }}>More +</Text>
          </TouchableOpacity>
        </ScrollView>

        {showMoreCategories && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 20 }}>
            {MORE_CATEGORIES.map(cat => (
              <TouchableOpacity
                key={cat}
                onPress={() => { setDailyVaypeCategory(cat); setShowMoreCategories(false); }}
                style={{
                  paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16,
                  backgroundColor: dailyVaypeCategory === cat ? C.accent : C.input,
                  borderWidth: 1, borderColor: dailyVaypeCategory === cat ? C.accent : C.border,
                }}
              >
                <Text style={{
                  color: dailyVaypeCategory === cat ? '#fff' : C.text, fontSize: 12, fontWeight: '600',
                }}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {dailyVaypeCategory && (
          <View style={{
            flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4,
            paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: 'rgba(112,92,246,0.10)',
          }}>
            <Icon name="checkmark-circle" size={18} color={C.accent} C={C} />
            <Text style={{ color: C.accent, fontWeight: '700', fontSize: 13 }}>Selected: {dailyVaypeCategory}</Text>
          </View>
        )}
          </>
        )}
      </ScrollView>
    </View>
  );

  const renderDailyVaypeFeed = () => {
    const item = dailyVaypeFeed[dailyVaypeIndex];
    const stats = item ? (dailyStatsMap[item.id] || { up: 0, down: 0, total: 0, upPct: 0, downPct: 0 }) : null;
    const myVote = item ? dailyVoteMap[item.id] : null;

    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        {/* Header */}
        <View style={{
          height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
        }}>
          <Text style={{ color: C.text, fontWeight: '900', fontSize: 17, letterSpacing: 0.3 }}>Daily VAYPE</Text>
          <TouchableOpacity
            onPress={() => { setDailyVaypeMode('create'); }}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 5,
              backgroundColor: 'rgba(112,92,246,0.15)', paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16,
            }}
          >
            <Text style={{ color: C.accent, fontWeight: '800', fontSize: 13 }}>Create</Text>
          </TouchableOpacity>
        </View>

        {/* Category tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ maxHeight: 48, flexGrow: 0 }}
          contentContainerStyle={{ paddingHorizontal: 12, alignItems: 'center', gap: 6, paddingVertical: 8 }}
        >
          {MAIN_CATEGORIES.map(cat => (
            <TouchableOpacity
              key={cat}
              onPress={() => {
                setSelectedDailyCategory(cat);
                setShowMoreCategories(false);
                loadDailyVaypeFeed(cat);
                loadDailyTop10(cat);
              }}
              style={{
                paddingHorizontal: 13, paddingVertical: 7, borderRadius: 16,
                backgroundColor: selectedDailyCategory === cat ? C.accent : 'transparent',
                borderWidth: selectedDailyCategory === cat ? 0 : 1,
                borderColor: C.border,
              }}
            >
              <Text style={{
                color: selectedDailyCategory === cat ? '#fff' : C.muted,
                fontWeight: '700', fontSize: 12,
              }}>{cat}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            onPress={() => setShowMoreCategories(s => !s)}
            style={{ paddingHorizontal: 12, paddingVertical: 7 }}
          >
            <Text style={{ color: C.accent, fontWeight: '700', fontSize: 12 }}>More</Text>
          </TouchableOpacity>
        </ScrollView>

        {showMoreCategories && (
          <View style={{
            flexDirection: 'row', flexWrap: 'wrap', gap: 7, paddingHorizontal: 12, paddingBottom: 10,
            backgroundColor: C.surface,
          }}>
            {MORE_CATEGORIES.map(cat => (
              <TouchableOpacity
                key={cat}
                onPress={() => {
                  setSelectedDailyCategory(cat);
                  setShowMoreCategories(false);
                  loadDailyVaypeFeed(cat);
                  loadDailyTop10(cat);
                }}
                style={{
                  paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14,
                  backgroundColor: selectedDailyCategory === cat ? C.accent : C.input,
                }}
              >
                <Text style={{
                  color: selectedDailyCategory === cat ? '#fff' : C.text, fontSize: 11, fontWeight: '600',
                }}>{cat}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {/* Top 10 strip */}
        <View style={{
          borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border,
          paddingVertical: 8, backgroundColor: C.surface,
        }}>
          <Text style={{ color: C.muted, fontSize: 11, fontWeight: '700', paddingHorizontal: 14, marginBottom: 6 }}>
            TOP 10 · {selectedDailyCategory}
          </Text>
          {dailyTop10.length === 0 ? (
            <Text style={{ color: C.muted, fontSize: 12, paddingHorizontal: 14, paddingBottom: 4 }}>
              Rankings appear after votes (refreshed every 5 min)
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}>
              {dailyTop10.map((r, i) => {
                const v = r.daily_vyros || r;
                return (
                  <TouchableOpacity
                    key={r.vaype_id || i}
                    style={{
                      width: 108, borderRadius: 12, overflow: 'hidden',
                      backgroundColor: C.card, borderWidth: 1, borderColor: C.border,
                    }}
                    onPress={() => {
                      // jump to this item if present in feed
                      const idx = dailyVaypeFeed.findIndex(x => x.id === r.vaype_id);
                      if (idx >= 0) setDailyVaypeIndex(idx);
                    }}
                  >
                    {v.media_url ? (
                      <Image source={{ uri: v.media_url }} style={{ width: '100%', height: 56 }} resizeMode="cover" />
                    ) : (
                      <View style={{ width: '100%', height: 56, backgroundColor: C.input }} />
                    )}
                    <View style={{ padding: 6 }}>
                      <Text style={{ color: C.accent, fontWeight: '800', fontSize: 11 }}>#{r.rank}</Text>
                      <Text style={{ color: C.text, fontSize: 10 }} numberOfLines={1}>{v.caption || '…'}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* Main vote card – fills remaining space */}
        {!item ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
            <View style={{
              width: 72, height: 72, borderRadius: 24, backgroundColor: 'rgba(112,92,246,0.12)',
              alignItems: 'center', justifyContent: 'center', marginBottom: 16,
            }}>
              <Text style={{ color: C.accent, fontSize: 32, fontWeight: '900', fontStyle: 'italic' }}>V</Text>
            </View>
            <Text style={{ color: C.text, fontWeight: '800', fontSize: 18 }}>No Daily VAYPEs yet</Text>
            <Text style={{ color: C.muted, textAlign: 'center', marginTop: 8, lineHeight: 20, fontSize: 14 }}>
              Be the first to publish today for this category, or switch category.
            </Text>
            <TouchableOpacity
              style={{
                marginTop: 22, backgroundColor: C.accent, paddingHorizontal: 24, paddingVertical: 13,
                borderRadius: 22,
              }}
              onPress={() => setDailyVaypeMode('create')}
            >
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>Create your VAYPE</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            {/* Media fills remaining height with no letterbox gaps */}
            <View
              style={{ flex: 1, backgroundColor: '#000', minHeight: 280 }}
              {...dailyVaypePanResponder.panHandlers}
            >
              {item.media_type === 'video' ? (
                <PostVideo
                  key={item.id + '-vid'}
                  uri={item.media_url}
                  style={{ width: '100%', height: '100%' }}
                  muted={false}
                  autoPlay
                  contentFit="contain"
                />
              ) : (
                <Image
                  key={item.id + '-img'}
                  source={{ uri: item.media_url }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="contain"
                />
              )}
              {/* Swipe hint */}
              <View pointerEvents="none" style={{
                position: 'absolute', bottom: 12, left: 0, right: 0, alignItems: 'center',
              }}>
                <Text style={{ color: 'rgba(255,255,255,0.55)', fontSize: 11, fontWeight: '600' }}>
                  Swipe up for next · down for previous
                </Text>
              </View>
            </View>

            {/* Bottom meta + voting panel — clear bottom nav + browser chrome */}
            <View style={{
              backgroundColor: C.surface,
              borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border,
              paddingHorizontal: 16, paddingTop: 12,
              paddingBottom: 18 + 50 + WEB_BROWSER_CHROME,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Avatar name={item.author?.display_name} size={38} C={C} uri={item.author?.avatar_url} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text style={{ color: C.text, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>
                      {item.author?.display_name || 'User'}
                    </Text>
                    <VerifiedBadge plan={item.author?.subscription_plan} size={14} />
                  </View>
                  <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>
                    @{item.author?.username || 'user'} · {item.category}
                  </Text>
                </View>
                <Text style={{ color: C.muted, fontSize: 11 }}>
                  {dailyVaypeIndex + 1}/{dailyVaypeFeed.length}
                </Text>
              </View>

              <Text style={{ color: C.text, fontSize: 15, lineHeight: 21, marginBottom: 12 }} numberOfLines={3}>
                {item.caption}
              </Text>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, marginBottom: 14 }}>
                <Text style={{ color: C.muted, fontSize: 13 }}>
                  <Text style={{ color: '#22C55E', fontWeight: '800' }}>{stats.upPct}%</Text> UP
                </Text>
                <Text style={{ color: C.muted, fontSize: 13 }}>
                  <Text style={{ color: '#EF4444', fontWeight: '800' }}>{stats.downPct}%</Text> DOWN
                </Text>
                <Text style={{ color: C.muted, fontSize: 13 }}>{stats.total} votes</Text>
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TouchableOpacity
                  onPress={async () => {
                    await castDailyVote(item, 'up');
                    // brief confirmation then optional auto-advance
                  }}
                  activeOpacity={0.85}
                  style={{
                    flex: 1, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: myVote === 'up' ? '#16A34A' : C.input,
                    borderWidth: myVote === 'up' ? 0 : 1, borderColor: C.border,
                  }}
                >
                  <Text style={{ color: myVote === 'up' ? '#fff' : C.text, fontWeight: '800', fontSize: 14 }}>
                    {myVote === 'up' ? '✓ UP' : 'VAYPE UP'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={async () => {
                    await castDailyVote(item, 'down');
                  }}
                  activeOpacity={0.85}
                  style={{
                    flex: 1, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
                    backgroundColor: myVote === 'down' ? '#DC2626' : C.input,
                    borderWidth: myVote === 'down' ? 0 : 1, borderColor: C.border,
                  }}
                >
                  <Text style={{ color: myVote === 'down' ? '#fff' : C.text, fontWeight: '800', fontSize: 14 }}>
                    {myVote === 'down' ? '✓ DOWN' : 'VAYPE DOWN'}
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={{ color: C.muted, fontSize: 11, textAlign: 'center', marginTop: 12 }}>
                Swipe up / down on the media · {dailyVaypeIndex + 1} of {dailyVaypeFeed.length}
              </Text>
            </View>
          </View>
        )}
      </View>
    );
  };


  const renderDailyVaypeMenu = () => {
    if (!dailyVaypeMenuItem) return null;
    const sheetBg = darkMode ? 'rgba(28,28,30,0.96)' : 'rgba(255,255,255,0.96)';
    return (
      <Modal visible transparent animationType="slide" onRequestClose={() => setDailyVaypeMenuItem(null)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setDailyVaypeMenuItem(null)}>
          <Pressable style={[styles.menuSheet, { backgroundColor: sheetBg }]} onPress={() => {}}>
            <View style={styles.menuHandle} />
            <Text style={[styles.menuTitle, { color: C.text }]}>Daily VAYPE</Text>
            <TouchableOpacity
              style={[styles.menuRow, { borderBottomColor: C.border }]}
              onPress={() => {
                const item = dailyVaypeMenuItem;
                setDailyVaypeMenuItem(null);
                shareDailyVaype(item);
              }}
              activeOpacity={0.7}
            >
              <Icon name="share-outline" size={20} color={C.text} C={C} />
              <Text style={[styles.menuRowText, { color: C.text }]}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.menuRow, styles.menuRowLast, { borderBottomColor: C.border }]}
              onPress={() => {
                const item = dailyVaypeMenuItem;
                setDailyVaypeMenuItem(null);
                // slight delay so sheet closes first
                setTimeout(() => deleteDailyVaype(item), 200);
              }}
              activeOpacity={0.7}
            >
              <Icon name="trash-outline" size={20} color="#F4212E" C={C} />
              <Text style={[styles.menuRowText, { color: '#F4212E' }]}>Delete</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuCancel} onPress={() => setDailyVaypeMenuItem(null)}>
              <Text style={[styles.menuCancelText, { color: C.text }]}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    );
  };

  const navItems = [
    { name: 'Home', icon: 'home-outline', active: 'home' },
    { name: 'Explore', icon: 'search-outline', active: 'search' },
    // Create opens Daily VAYPE — use branded V mark instead of generic +
    { name: 'Create', icon: 'vaype', active: 'vaype' },
    { name: 'Notifications', icon: 'notifications-outline', active: 'notifications' },
    { name: 'Messages', icon: 'mail-outline', active: 'mail' },
    { name: 'Profile', icon: 'person-outline', active: 'person' },
  ];

  if (authLoading) {
    return (
      <View style={[styles.loadingScreen, { backgroundColor: C.bg }]}>
        <ActivityIndicator size="large" color={C.accent} />
        <Text style={{ color: C.muted, marginTop: 14 }}>Loading VAYPE...</Text>
      </View>
    );
  }

  if (!session) return <AuthScreen />;

  // Push main screen to the right while drawer opens (X-style)
  const contentTranslateX = sideDrawerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, SIDE_DRAWER_W * 0.92],
  });

  // Long Reads screens use a clean white shell (no dark bleed at bottom)
  const isLongReadsShell = screen === 'LongReads'
    || screen === 'CreateArticle'
    || screen === 'ArticleReader'
    || screen === 'ArticleDrafts';
  const isFundShell = screen === 'VaypeFund'
    || screen === 'CreateCampaign'
    || screen === 'FundDrafts'
    || screen === 'MyCampaigns';
  const isAwardsShell = screen === 'VaypeAwards';
  const isCommunitiesShell = screen === 'Communities';
  const shellBg = (isLongReadsShell || isFundShell || isAwardsShell || isCommunitiesShell) ? '#FFFFFF' : C.bg;

  return (
    <View style={[
      styles.safe,
      {
        backgroundColor: shellBg,
        flex: 1,
        overflow: 'hidden',
        // Android Chrome's 100vh can include space behind browser UI.
        // Use dynamic viewport so the shell + bottom nav stay in the visible area.
        height: IS_ANDROID_WEB ? '100dvh' : (Platform.OS === 'web' ? '100vh' : SCREEN_H),
        minHeight: IS_ANDROID_WEB ? '100dvh' : SCREEN_H,
      },
    ]}>
      <Animated.View
        style={{
          flex: 1,
          backgroundColor: shellBg,
          height: '100%',
          transform: [{ translateX: contentTranslateX }],
        }}
        {...(!sideDrawerOpen ? edgeDrawerPan.panHandlers : {})}
      >
        <SafeAreaView style={[styles.safe, { backgroundColor: shellBg, flex: 1, paddingBottom: 0 }]}>
      <StatusBar
        barStyle={isLongReadsShell || isFundShell || isAwardsShell || isCommunitiesShell || !darkMode ? 'dark-content' : 'light-content'}
        backgroundColor={shellBg}
      />
      {screen !== 'Chat' && screen !== 'VideoPost' && screen !== 'DailyVaype' && screen !== 'Profile' && screen !== 'PublicProfile' && screen !== 'Settings' && screen !== 'Subscriptions' && screen !== 'LongReads' && screen !== 'CreateArticle' && screen !== 'ArticleReader' && screen !== 'ArticleDrafts' && screen !== 'VaypeFund' && screen !== 'CreateCampaign' && screen !== 'FundDrafts' && screen !== 'MyCampaigns' && screen !== 'VaypeAwards' && screen !== 'Communities' && renderHeader()}

      <KeyboardAvoidingView
        style={styles.main}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        {screen === 'Chat' ? (
          renderChat()
        ) : screen === 'VideoPost' ? (
          renderVideoPost()
        ) : screen === 'DailyVaype' ? (
          dailyVaypeMode === 'create' ? renderDailyVaypeCreate() : renderDailyVaypeFeed()
        ) : (
          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={{
              // Space for overlaid bottom nav (not in layout flow)
              paddingBottom: 60 + WEB_BROWSER_CHROME,
            }}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={16}
            bounces
            alwaysBounceVertical
            onScrollBeginDrag={(e) => {
              if (screen !== 'Home') return;
              const y = e.nativeEvent.contentOffset?.y ?? 0;
              homePullStartY.current = y <= 2 ? (e.nativeEvent.contentOffset?.y ?? 0) : null;
              homePullTriggered.current = false;
            }}
            onScrollEndDrag={(e) => {
              if (screen !== 'Home' || refreshing) return;
              const y = e.nativeEvent.contentOffset?.y ?? 0;
              // Pull past top (native overscroll) or still at top after downward drag
              if (y < -40 || (homePullStartY.current != null && homePullStartY.current <= 2 && y <= 0)) {
                // only if user dragged down from top — y still near 0 is weak; require overscroll on native
                if (y < -24) {
                  homePullTriggered.current = true;
                  refresh();
                }
              }
              homePullStartY.current = null;
            }}
            onTouchStart={(e) => {
              if (screen !== 'Home') return;
              if ((lastHomeScrollY.current || 0) > 8) {
                homePullStartY.current = null;
                return;
              }
              homePullStartY.current = e.nativeEvent.pageY;
              homePullTriggered.current = false;
              setPullDistance(0);
            }}
            onTouchMove={(e) => {
              if (screen !== 'Home' || homePullStartY.current == null || refreshing) return;
              if ((lastHomeScrollY.current || 0) > 8) return;
              const dy = Math.max(0, e.nativeEvent.pageY - homePullStartY.current);
              setPullDistance(Math.min(dy, 120));
            }}
            onTouchEnd={(e) => {
              if (screen !== 'Home' || refreshing) {
                setPullDistance(0);
                homePullStartY.current = null;
                return;
              }
              if (homePullStartY.current == null) return;
              const dy = e.nativeEvent.pageY - homePullStartY.current;
              if (dy > 64 && (lastHomeScrollY.current || 0) <= 8 && !homePullTriggered.current) {
                homePullTriggered.current = true;
                setPullDistance(72);
                refresh();
              } else {
                setPullDistance(0);
              }
              homePullStartY.current = null;
            }}
            onScroll={(e) => {
              if (screen === 'Home') handleHomeScroll(e);
              if (screen === 'Profile' || screen === 'PublicProfile') handleProfileScroll(e);
              if (screen === 'VaypeFund') {
                const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
                if (distanceFromBottom < 420 && !fundLoadingMoreRef.current) {
                  const type = fundTab === 'Projects' ? 'project' : 'donation';
                  const hasMore = type === 'project' ? fundProjectsHasMoreRef.current : fundDonationsHasMoreRef.current;
                  if (hasMore) loadFundCampaigns(type, { append: true });
                }
              }
              if (screen === 'Communities') {
                const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
                if (distanceFromBottom < 420 && !communityLoadingMoreRef.current && communityHasMoreRef.current) {
                  if (communityTab === 'Home' && communityHomeFilter !== 'My Communities') {
                    loadCommunityPosts({ append: true, tab: 'Home', filter: communityHomeFilter });
                  } else if (communityTab === 'Explore') {
                    loadCommunityPosts({ append: true, tab: 'Explore', category: communityExploreCategory });
                  }
                }
              }
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={refresh}
                tintColor={C.accent}
                colors={[C.accent]}
                progressViewOffset={screen === 'Home' ? 8 : 0}
              />
            }
          >
            {screen === 'Home' && (pullDistance > 0 || refreshing) && (
              <View style={{
                height: refreshing ? 52 : Math.max(pullDistance * 0.55, 0),
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}>
                {(refreshing || pullDistance > 48) ? (
                  <ActivityIndicator size="small" color={C.accent} />
                ) : (
                  <Text style={{ color: C.muted, fontSize: 12, fontWeight: '600' }}>
                    Pull to refresh
                  </Text>
                )}
              </View>
            )}
            {screen === 'Home' && renderFeed()}
            {screen === 'Compose' && renderComposer()}
            {screen === 'Explore' && renderExplore()}
            {screen === 'Profile' && renderProfile()}
            {screen === 'PublicProfile' && renderPublicProfile()}
            {screen === 'People' && renderPeople()}
            {screen === 'Settings' && renderSettings()}
            {screen === 'Subscriptions' && renderSubscriptions()}
            {screen === 'CreatorHub' && renderCreatorHub()}
            {screen === 'Earnings' && renderEarnings()}
            {screen === 'Wallet' && renderWallet()}
            {screen === 'VaypeFund' && renderVaypeFund()}
            {screen === 'FundDrafts' && renderFundDrafts()}
            {screen === 'MyCampaigns' && renderMyCampaigns()}
            {screen === 'VaypeAwards' && renderVaypeAwards()}
            {screen === 'Communities' && renderCommunities()}
            {screen === 'CreateCampaign' && renderCreateCampaign()}
            {screen === 'LongReads' && renderLongReads()}
            {screen === 'ArticleDrafts' && renderArticleDrafts()}
            {screen === 'CreateArticle' && renderCreateArticle()}
            {screen === 'ArticleReader' && renderArticleReader()}
            {screen === 'Discussion' && renderDiscussion()}
            {screen === 'Notifications' && renderNotifications()}
            {screen === 'Messages' && renderMessages()}
          </ScrollView>
        )}
        {screen === 'Home' && newPostsAvailable > 0 && (
          <TouchableOpacity
            onPress={showNewPosts}
            activeOpacity={0.9}
            accessibilityRole="button"
            accessibilityLabel={`Show ${newPostsAvailable} new posts`}
            style={{
              position: 'absolute',
              top: 10,
              alignSelf: 'center',
              zIndex: 100,
              elevation: 18,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 18,
              paddingVertical: 10,
              borderRadius: 24,
              backgroundColor: X_BLUE,
              shadowColor: '#000',
              shadowOpacity: 0.22,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 3 },
              minHeight: 40,
            }}
          >
            <Icon name="arrow-up" size={16} color="#FFFFFF" C={C} />
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '800', marginLeft: 7 }}>
              Show {newPostsAvailable} new {newPostsAvailable === 1 ? 'post' : 'posts'}
            </Text>
          </TouchableOpacity>
        )}
      </KeyboardAvoidingView>

      {screen === 'Home' && bottomNavVisible && (
        <TouchableOpacity
          style={[styles.floatingAddButton, { bottom: 58 + WEB_BROWSER_CHROME }]}
          onPress={openComposer}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Create a post"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Icon name="add" size={30} color="#FFFFFF" C={C} />
        </TouchableOpacity>
      )}

      {screen === 'Profile' && (
        <TouchableOpacity
          style={[styles.floatingAddButton, {
            backgroundColor: X_BLUE,
            zIndex: 50,
            elevation: 16,
            bottom: 58 + WEB_BROWSER_CHROME,
          }]}
          onPress={() => {
            // Always open Daily VAYPE create flow from Profile V button
            setShowMoreCategories(false);
            setDailyVaypeMode('create');
            setScreen('DailyVaype');
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Create Daily VAYPE"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={{ color: '#FFFFFF', fontSize: 26, fontWeight: '900', fontStyle: 'italic' }}>V</Text>
        </TouchableOpacity>
      )}

      {screen !== 'Chat' && screen !== 'VideoPost' && screen !== 'Subscriptions' && screen !== 'LongReads' && screen !== 'CreateArticle' && screen !== 'ArticleReader' && screen !== 'ArticleDrafts' && screen !== 'VaypeFund' && screen !== 'CreateCampaign' && screen !== 'FundDrafts' && screen !== 'MyCampaigns' && screen !== 'VaypeAwards' && screen !== 'Communities' && (
        <Animated.View
          pointerEvents={bottomNavVisible ? 'auto' : 'none'}
          style={[
          styles.bottomNav,
          {
            // Overlay only — must not reserve layout height (that caused the
            // leftover white/black footer box when the bar slid away).
            // Always absolute so Android Chrome anchors to the 100dvh shell
            // (fixed can attach to the wrong containing block under transforms).
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 50,
            elevation: 24,
            overflow: 'visible',
            backgroundColor: C.tab,
            borderTopColor: C.border,
            paddingTop: Platform.OS === 'web' && WEB_BROWSER_CHROME > 0 ? 4 : 0,
            paddingBottom: WEB_BROWSER_CHROME,
            minHeight: 52 + WEB_BROWSER_CHROME,
            height: 52 + WEB_BROWSER_CHROME,
            alignItems: 'center',
            opacity: bottomNavAnim.interpolate({
              inputRange: [0, 1],
              outputRange: [1, 0],
            }),
            // Hide on scroll down / show on scroll up (native Android, iOS, web)
            transform: [{
              translateY: bottomNavAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 50 + WEB_BROWSER_CHROME + 24],
              }),
            }],
          },
        ]}>
          {navItems.map(item => {
            const selected = screen === item.name ||
              (item.name === 'Create' && (screen === 'Compose' || screen === 'DailyVaype'));

            return (
              <TouchableOpacity
                key={item.name}
                style={styles.navItem}
                onPress={() => {
                  if (item.name === 'Create') {
                    // Daily VAYPE discovery (spec: replace Create section)
                    setScreen('DailyVaype');
                    setWebPath('/daily');
                    setSelectedDailyCategory('General');
                    loadDailyVaypeFeed('General');
                    loadDailyTop10('General');
                    return;
                  }

                  if (item.name === 'Home') {
                    setHomeHeaderVisible(true);
                    setBottomNavVisible(true);
                    lastHomeScrollY.current = 0;
                  }
                  if (item.name === 'Profile') {
                    setProfileStickyVisible(false);
                    lastProfileScrollY.current = 0;
                  }
                  if (item.name === 'Explore') {
                    setExploreMainTab('Trending');
                    loadExploreData();
                    const cat = selectedExploreCategory || 'Trending';
                    const list = dynamicCategoryTopics[cat]?.length
                      ? dynamicCategoryTopics[cat]
                      : (EXPLORE_TOPIC_SEEDS[cat] || ['Today']);
                    const topic = selectedExploreTopic || list[0];
                    setSelectedExploreTopic(topic);
                    loadExploreTopicPosts(cat, topic);
                  }
                  // X-style: tap Home while already on Home → refresh feed
                  if (item.name === 'Home' && screen === 'Home') {
                    try { scrollRef.current?.scrollTo?.({ y: 0, animated: true }); } catch (_) {}
                    refresh();
                    return;
                  }
                  setScreen(item.name);

                  // Keep every primary tab addressable and shareable like X.
                  const sectionPaths = {
                    Home: '/',
                    Explore: '/explore',
                    Notifications: '/notifications',
                    Messages: '/messages',
                  };
                  if (item.name === 'Profile') {
                    setWebPath(profile?.username ? `/@${profile.username}` : '/profile');
                  } else if (sectionPaths[item.name]) {
                    setWebPath(sectionPaths[item.name]);
                  }

                  if (item.name === 'Profile') {
                    loadBookmarks();
                    loadFollowing();
                    loadMutesAndBlocks();
                    loadMyTodayVaype();
                    loadProfileTimeline('Posts');
                    loadProfileTimeline('Reposts');
                    if (profileTab === 'VAYPE') loadUserDailyHistory(user.id);
                    supabase.from('follows')
                      .select('follower_id', { count: 'exact', head: true })
                      .eq('following_id', user.id)
                      .then(({ count, error }) => {
                        if (!error) {
                          setProfileCounts(current => ({
                            ...current,
                            followers: count || 0,
                          }));
                        }
                      });
                  }

                  if (item.name === 'Notifications') loadNotifications();
                  if (item.name === 'Messages') loadConversations();
                }}
              >
                {/* Fixed icon box so badge anchors to the icon, not the full tab width */}
                <View style={{
                  width: 32,
                  height: 28,
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  overflow: 'visible',
                }}>
                  {item.name === 'Create' ? (
                    <View style={{
                      width: 28, height: 28, borderRadius: 14,
                      backgroundColor: selected
                        ? (darkMode ? '#E7E9EA' : '#0F1419')
                        : 'transparent',
                      alignItems: 'center', justifyContent: 'center',
                    }}>
                      <Text style={{
                        color: selected
                          ? (darkMode ? '#0F1419' : '#FFFFFF')
                          : (darkMode ? '#71767B' : '#536471'),
                        fontSize: 16, fontWeight: '900', fontStyle: 'italic', lineHeight: 18,
                      }}>V</Text>
                    </View>
                  ) : (
                    <Icon
                      name={selected ? item.active : item.icon}
                      size={23}
                      color={selected
                        ? (darkMode ? '#E7E9EA' : '#0F1419')
                        : (darkMode ? '#71767B' : '#536471')}
                      C={C}
                    />
                  )}
                  {item.name === 'Notifications' && unreadNotifications > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>
                        {unreadNotifications > 9 ? '9+' : unreadNotifications}
                      </Text>
                    </View>
                  )}
                  {item.name === 'Messages' && unreadMessages > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>
                        {unreadMessages > 9 ? '9+' : unreadMessages}
                      </Text>
                    </View>
                  )}
                </View>
                {selected && (
                  <View style={[styles.navDot, {
                    backgroundColor: darkMode ? '#E7E9EA' : '#0F1419',
                  }]} />
                )}
              </TouchableOpacity>
            );
          })}
        </Animated.View>
      )}

      {renderProfileStickyHeader()}
      {renderPostMenu()}
      {renderEditModal()}
      {renderContactModal()}
      {renderDailyVaypeMenu()}
        </SafeAreaView>
      </Animated.View>

      {renderSideDrawer()}

      {/* Community post FAB — outside drawer transform so it stays fixed bottom-right */}
      {screen === 'Communities'
        && !communitySearchOpen
        && !communityComposeOpen
        && !communityFabSheet
        && communityView !== 'settings'
        && (
          (communityView === 'detail' && joinedCommunityIds.includes(String(selectedCommunity?.id)))
          || (communityView === 'main' && (communityTab === 'Home' || communityTab === 'Explore'))
        ) ? (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            if (communityView === 'detail' && selectedCommunity) {
              setCommunityComposeTarget(selectedCommunity);
              setCommunityComposeOpen(true);
              return;
            }
            loadJoinedCommunities();
            loadCommunityCatalog();
            if (!joinedCommunityIds.length) {
              Alert.alert(
                'Join a community first',
                'Join at least one community to publish. Open Explore or Search to join.',
              );
              return;
            }
            setCommunityFabSheet(true);
          }}
          style={{
            position: Platform.OS === 'web' ? 'fixed' : 'absolute',
            right: 18,
            bottom: 24 + WEB_BROWSER_CHROME,
            width: 56,
            height: 56,
            borderRadius: 28,
            backgroundColor: X_BLUE,
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 4 },
            elevation: 20,
            zIndex: 100000,
          }}
        >
          <Icon name="add" size={30} color="#FFFFFF" C={C} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  main: { flex: 1 },
  scroll: { flex: 1 },
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  header: {
    height: 58,
    paddingHorizontal: 17,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  logoMark: {
    width: 30, height: 30, borderRadius: 10, backgroundColor: '#211B3C',
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  logoLetter: {
    color: '#C7BCFF', fontSize: 21, fontWeight: '900', fontStyle: 'italic',
  },
  logoOrbit: {
    position: 'absolute', width: 34, height: 12, borderWidth: 1.5,
    borderColor: '#A99AFF', borderRadius: 20,
    transform: [{ rotate: '-35deg' }],
  },
  logoText: { fontSize: 18, fontWeight: '900', letterSpacing: 2.2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 17 },
  headerIcon: { padding: 5 },
  headerAvatar: { padding: 2 },

  feedTabs: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    height: 49,
  },
  feedTab: {
    flex: 1, alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  feedTabText: { fontSize: 14, fontWeight: '700' },
  activeLine: {
    position: 'absolute', bottom: 0, height: 3, width: 58, borderRadius: 4,
  },

  composer: {
    flexDirection: 'row', gap: 12, paddingHorizontal: 16,
    paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  composerBody: { flex: 1, minWidth: 0 },
  composerInput: {
    fontSize: 16, minHeight: 65, textAlignVertical: 'top',
    paddingTop: 7, paddingHorizontal: 0, borderWidth: 0,
    outlineStyle: 'none', outlineWidth: 0, outlineColor: 'transparent',
    borderColor: 'transparent', backgroundColor: 'transparent',
  },
  composerBottom: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginTop: 10,
  },
  composerHint: { fontSize: 11 },
  postButton: {
    minWidth: 66, height: 34, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 17,
  },
  postButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },

  mediaPickerArea: { width: '100%', marginTop: 8 },
  mediaPickerButton: {
    flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start',
    gap: 7, paddingVertical: 8, paddingHorizontal: 10,
    borderRadius: 18, backgroundColor: 'rgba(29,155,240,0.12)',
  },
  mediaPickerText: { fontSize: 13, fontWeight: '700' },
  mediaPreviewWrap: {
    width: '100%', height: 220, marginTop: 10,
    borderRadius: 14, overflow: 'hidden', backgroundColor: '#10131C',
    position: 'relative',
  },
  mediaPreview: { width: '100%', height: '100%' },
  removeMediaButton: {
    position: 'absolute', top: 9, right: 9,
    width: 32, height: 32, borderRadius: 16,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  mediaTypeLabel: {
    position: 'absolute', left: 10, bottom: 10,
    paddingHorizontal: 9, paddingVertical: 5,
    borderRadius: 7, backgroundColor: 'rgba(0,0,0,0.65)',
  },
  mediaTypeLabelText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  postMedia: {
    width: '100%', height: 260, marginTop: 11,
    borderRadius: 14, backgroundColor: '#000000',
  },

  post: {
    flexDirection: 'row',
    gap: 11,
    paddingHorizontal: 16,
    paddingTop: 15,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  postBody: { flex: 1, minWidth: 0 },
  postHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 27,
  },
  postIdentity: {
    flex: 1, minWidth: 0, flexDirection: 'row',
    alignItems: 'center', gap: 5,
  },
  displayName: { fontSize: 14, fontWeight: '800', flexShrink: 1 },
  handle: { fontSize: 12, flexShrink: 1 },
  dot: { fontSize: 13 },
  timestamp: { fontSize: 12 },
  moreButton: { marginLeft: 'auto', paddingLeft: 5 },
  postContent: {
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: 0.1,
    marginTop: 6,
    flexShrink: 1,
  },
  repostLabel: { fontSize: 11, marginBottom: 8, flex: 1 },
  repostHeaderRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 4, gap: 8,
  },
  followButton: {
    minWidth: 76, height: 28, paddingHorizontal: 12, borderWidth: 1,
    borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginLeft: 4,
  },
  followButtonText: { fontSize: 11, fontWeight: '800' },
  originalPost: {
    borderWidth: 1, borderRadius: 14, padding: 11, marginTop: 7,
  },
  originalHeader: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
  },
  originalIdentity: {
    flex: 1, minWidth: 0, flexDirection: 'row',
    alignItems: 'center', gap: 5,
  },
  actions: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginTop: 16, paddingRight: 9,
  },
  action: {
    flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 30,
  },
  actionText: { fontSize: 11 },
  latestComment: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 9,
    marginTop: 12, paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  latestCommentBody: { flex: 1, minWidth: 0 },
  latestCommentName: { fontSize: 12, fontWeight: '700' },
  latestCommentText: { fontSize: 13, lineHeight: 19, marginTop: 3 },
  fullDiscussionButton: {
    alignSelf: 'flex-start', paddingTop: 9, paddingBottom: 2,
  },
  fullDiscussionText: { fontSize: 12, fontWeight: '700' },

  floatingAddButton: {
    position: 'absolute', right: 20, bottom: 76, width: 58, height: 58,
    borderRadius: 29, backgroundColor: X_BLUE, alignItems: 'center',
    justifyContent: 'center', elevation: 10, zIndex: 20,
    shadowColor: '#000000', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25, shadowRadius: 6,
  },

  composePage: { flex: 1, minHeight: 420, paddingHorizontal: 17, paddingTop: 8 },
  composeHeader: {
    height: 50, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#333333', marginBottom: 22,
  },
  composeClose: {
    width: 35, height: 40, alignItems: 'flex-start', justifyContent: 'center',
  },
  composeTitle: { fontSize: 16, fontWeight: '800' },
  composeContent: { flexDirection: 'row', gap: 13, minHeight: 180 },
  composeInput: {
    flex: 1, minHeight: 180, fontSize: 18, lineHeight: 26,
    textAlignVertical: 'top', padding: 0, borderWidth: 0,
    outlineStyle: 'none', outlineWidth: 0, outlineColor: 'transparent',
    borderColor: 'transparent', backgroundColor: 'transparent',
  },
  composeFooter: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingVertical: 16,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#333333',
  },
  composeHint: { fontSize: 12 },
  composePostButton: { minWidth: 82, height: 38 },
  composePostButtonTop: {
    minWidth: 70,
    height: 34,
    borderRadius: 17,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composePostButtonTopText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  quoteCard: {
    marginHorizontal: 16,
    marginTop: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
  },
  quoteCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  quoteCardName: {
    flex: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  quoteCardText: {
    fontSize: 15,
    lineHeight: 21,
    marginBottom: 8,
  },
  quoteCardMedia: {
    width: '100%',
    height: 160,
    borderRadius: 12,
    backgroundColor: '#10131C',
    marginTop: 4,
  },

  empty: {
    alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 35, paddingVertical: 65,
  },
  emptyIcon: {
    width: 62, height: 62, borderRadius: 22, alignItems: 'center',
    justifyContent: 'center', marginBottom: 17,
  },
  emptyTitle: { fontSize: 19, fontWeight: '800', textAlign: 'center' },
  emptyText: {
    fontSize: 13, lineHeight: 20, textAlign: 'center', marginTop: 8,
  },
  page: { padding: 18 },
  pageTitle: { fontSize: 25, fontWeight: '900', marginBottom: 20 },
  searchInput: {
    height: 46, borderRadius: 24, paddingHorizontal: 17,
    fontSize: 14, marginBottom: 27,
  },
  sectionTitle: { fontSize: 17, fontWeight: '800' },

  /* Messages inbox design */
  messagesPage: { flex: 1, minHeight: 520 },
  messagesHeader: {
    minHeight: 78,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  messagesTitle: { fontSize: 24, fontWeight: '900', letterSpacing: -0.5 },
  messagesSubtitle: { fontSize: 12, marginTop: 4 },
  newMessageIcon: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  messageSearch: {
    height: 43,
    marginHorizontal: 16,
    marginTop: 14,
    marginBottom: 10,
    paddingHorizontal: 14,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  messageSearchInput: { flex: 1, fontSize: 14, paddingVertical: 8 },
  messageTabs: {
    height: 48,
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  messageTab: {
    flex: 1, alignItems: 'center',
    justifyContent: 'center', position: 'relative',
  },
  messageTabText: { fontSize: 13, fontWeight: '700' },
  messageTabLine: {
    position: 'absolute', bottom: 0,
    height: 3, width: 48, borderRadius: 3,
  },
  messagesEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 35,
    paddingTop: 65,
    paddingBottom: 75,
  },
  messagesEmptyIcon: {
    width: 76, height: 76, borderRadius: 26,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 20,
  },
  messagesEmptyTitle: {
    fontSize: 22, fontWeight: '900', textAlign: 'center',
  },
  messagesEmptyText: {
    fontSize: 14, lineHeight: 21,
    textAlign: 'center', marginTop: 9,
  },
  startMessageButton: {
    minHeight: 42, borderRadius: 22,
    paddingHorizontal: 22, alignItems: 'center',
    justifyContent: 'center', marginTop: 22,
  },
  startMessageButtonText: {
    color: '#FFFFFF', fontSize: 13, fontWeight: '800',
  },

  messageProfileButton: {
    height: 34, borderWidth: 1, borderRadius: 18,
    paddingHorizontal: 11, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 5,
  },
  messageProfileButtonText: { fontSize: 11, fontWeight: '800' },
  conversationRow: {
    minHeight: 76, flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 17, paddingVertical: 11, gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  conversationBody: { flex: 1, minWidth: 0 },
  conversationTop: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', gap: 8,
  },
  conversationName: { flex: 1, fontSize: 14, fontWeight: '800' },
  conversationTime: { fontSize: 11 },
  conversationPreview: { fontSize: 13, marginTop: 6 },

  /* Chat screen – fixed header + fixed composer */
  chatPage: {
    flex: 1,
    minHeight: 0,
  },
  chatHeader: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chatBackButton: {
    width: 28,
    height: 42,
    justifyContent: 'center',
  },
  chatHeaderIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chatHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  chatHeaderName: {
    fontSize: 14,
    fontWeight: '800',
  },
  chatHeaderHandle: {
    fontSize: 11,
    marginTop: 2,
  },
  chatLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatEmpty: {
    flex: 1,
    minHeight: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  chatEmptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  chatEmptyText: {
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
    textAlign: 'center',
  },
  chatMessagesScroll: {
    flex: 1,
  },
  chatMessageList: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 14,
    paddingVertical: 16,
    gap: 10,
  },
  chatBubble: {
    maxWidth: '82%',
    minWidth: 70,
    borderRadius: 17,
    paddingHorizontal: 13,
    paddingTop: 9,
    paddingBottom: 7,
  },
  chatBubbleMine: {
    alignSelf: 'flex-end',
    borderBottomRightRadius: 5,
  },
  chatBubbleOther: {
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 5,
  },
  chatBubbleText: {
    fontSize: 14,
    lineHeight: 20,
  },
  chatBubbleTime: {
    fontSize: 9,
    alignSelf: 'flex-end',
    marginTop: 5,
  },
  chatComposer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  chatInput: {
    flex: 1,
    maxHeight: 110,
    minHeight: 42,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 9,
    fontSize: 14,
    textAlignVertical: 'center',
  },
  chatSendButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },

  bottomNav: {
    height: 50, borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-around', paddingHorizontal: 4,
    // Inline style sets position absolute/fixed so hide-on-scroll
    // does not leave an empty white/black layout strip.
  },
  navItem: {
    flex: 1, height: 52, alignItems: 'center', justifyContent: 'center', paddingTop: 0,
    overflow: 'visible',
  },
  navDot: { width: 4, height: 4, borderRadius: 2, marginTop: 3 },
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#F04464',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    zIndex: 5,
    elevation: 6,
  },
  badgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', lineHeight: 12 },

  profileCover: { height: 135, overflow: 'hidden', position: 'relative' },
  profileCoverImage: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    width: '100%', height: '100%',
  },
  profileCoverOrbit: {
    position: 'absolute', width: 280, height: 100, borderRadius: 100,
    borderWidth: 1, borderColor: '#6655B8', right: -80, top: 20,
    transform: [{ rotate: '-25deg' }],
  },
  profileInfo: { paddingHorizontal: 17, paddingBottom: 19 },
  profileTop: {
    flexDirection: 'row', justifyContent: 'space-between',
    alignItems: 'center', marginTop: -48,
  },
  profileButtons: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 49,
  },
  profileMetaBlock: { marginTop: 10, gap: 6 },
  profileLocationWebsiteRow: { flexDirection: 'row', alignItems: 'center', columnGap: 14, rowGap: 6 },
  contactNote: { fontSize: 13, lineHeight: 19, paddingHorizontal: 16, paddingTop: 8 },
  profileMapPreview: { flexDirection: 'row', minHeight: 86, borderWidth: 1, borderRadius: 13, overflow: 'hidden', marginTop: 12 },
  profileMapPattern: { width: 104, minHeight: 86, backgroundColor: '#DDE8E5', overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  profileMapRoad: { position: 'absolute', height: 7, width: 150, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#C8D4D0' },
  profileMapRoadOne: { transform: [{ rotate: '28deg' }] },
  profileMapRoadTwo: { transform: [{ rotate: '-48deg' }], top: 28 },
  profileMapRoadThree: { transform: [{ rotate: '82deg' }], left: 18 },
  profileMapPin: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#E5484D', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' },
  profileMapDetails: { flex: 1, paddingHorizontal: 12, paddingVertical: 10, justifyContent: 'center' },
  profileMapTitle: { fontSize: 13, fontWeight: '800' },
  profileMapAddress: { fontSize: 12, marginTop: 3 },
  profileMapOpen: { fontSize: 11, fontWeight: '700', marginTop: 5 },
  locationPrivacyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12, marginBottom: 8 },
  locationPrivacySwitch: { width: 42, height: 24, borderRadius: 12, padding: 3, justifyContent: 'center' },
  locationPrivacyKnob: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#FFFFFF' },
  profileMetaRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2,
  },
  profileMetaText: { fontSize: 13, flexShrink: 1 },
  profileActionRow: {
    flexDirection: 'row', gap: 10, marginTop: 14,
  },
  profileActionBtn: {
    flex: 1, height: 36, borderRadius: 18, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10,
  },
  profileActionBtnText: { fontSize: 13, fontWeight: '800' },
  settingsIconButton: {
    width: 38, height: 38, borderRadius: 19,
    alignItems: 'center', justifyContent: 'center', backgroundColor: X_BLUE,
  },
  signOutButton: {
    flexDirection: 'row', gap: 6, alignItems: 'center',
    borderRadius: 18, paddingHorizontal: 12, paddingVertical: 9,
    backgroundColor: X_BLUE,
  },
  signOutText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  profileName: { fontSize: 21, fontWeight: '900', marginTop: 12 },
  profileBio: { fontSize: 14, lineHeight: 21, marginTop: 14, marginBottom: 9 },
  followingCount: { fontSize: 12, marginTop: 12 },
  countsRow: {
    flexDirection: 'row', alignItems: 'center', gap: 24, marginTop: 12,
  },
  countButton: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  countNumber: { fontSize: 13, fontWeight: '800' },
  countCaption: { fontSize: 12 },

  profileTabs: {
    height: 49, flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  profileTabButton: {
    flex: 1, alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  profileTabText: { fontSize: 14, fontWeight: '700' },
  profileActiveLine: {
    position: 'absolute', bottom: 0, width: 65, height: 3, borderRadius: 4,
  },
  bookmarkTabLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  backButton: {
    height: 48, flexDirection: 'row', alignItems: 'center',
    gap: 15, paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backText: { fontSize: 16, fontWeight: '800' },
  replyComposer: {
    flexDirection: 'row', gap: 12, padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  replyInputArea: { flex: 1, alignItems: 'flex-end' },
  replyInput: {
    width: '100%', minHeight: 55, fontSize: 15, textAlignVertical: 'top',
  },

  personRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingHorizontal: 16,
    paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth,
  },
  personIdentity: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11,
  },

  notificationHeader: {
    minHeight: 58, paddingHorizontal: 17, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  notificationRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  notificationBody: { flex: 1, gap: 5 },
  notificationText: { fontSize: 13, lineHeight: 19 },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },

  settingsPage: { paddingHorizontal: 18, paddingBottom: 35 },
  settingsHeader: {
    height: 55, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 22,
  },
  settingsBack: { width: 38, height: 42, justifyContent: 'center' },
  settingsTitle: { fontSize: 18, fontWeight: '800' },
  settingsSectionTitle: {
    fontSize: 16, fontWeight: '800', marginTop: 18, marginBottom: 14,
  },
  settingsLabel: { fontSize: 12, fontWeight: '700', marginBottom: 7, marginTop: 10 },
  settingsEmailBox: {
    minHeight: 46, borderRadius: 11, borderWidth: 1,
    paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  settingsEmailText: { fontSize: 14, flexShrink: 1 },
  settingsInput: {
    minHeight: 46, borderRadius: 11, borderWidth: 1,
    paddingHorizontal: 13, fontSize: 14,
  },
  settingsHandleRow: {
    minHeight: 46, borderRadius: 11, borderWidth: 1,
    paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center',
  },
  settingsAt: { fontSize: 15, fontWeight: '700', marginRight: 5 },
  settingsHandleInput: {
    flex: 1, fontSize: 14, paddingVertical: 10, outlineStyle: 'none',
  },
  settingsHint: { fontSize: 11, lineHeight: 16, marginTop: 6 },
  handleAvailable: {
    color: '#20A66A', fontSize: 12, fontWeight: '700', marginTop: 7,
  },
  handleTaken: {
    color: '#E05252', fontSize: 12, fontWeight: '700', marginTop: 7,
  },
  settingsBioInput: { minHeight: 90, paddingTop: 12, textAlignVertical: 'top' },
  settingsPhotoRow: {
    flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', marginBottom: 17, gap: 10,
  },
  settingsPhotoPreview: {
    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  settingsPhotoTitle: { fontSize: 13, fontWeight: '700' },
  settingsPhotoButton: {
    minWidth: 75, height: 35, borderWidth: 1, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12,
  },
  settingsPhotoButtonText: { fontSize: 12, fontWeight: '700' },
  settingsCoverPreview: {
    width: 70, height: 45, borderRadius: 8, backgroundColor: '#292342',
  },
  settingsCoverPlaceholder: {
    width: 70, height: 45, borderRadius: 8, backgroundColor: '#292342',
    alignItems: 'center', justifyContent: 'center',
  },
  settingsSaveButton: {
    height: 46, borderRadius: 24,
    alignItems: 'center', justifyContent: 'center', marginTop: 25,
  },
  settingsSaveText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },

  /* X-style immersive video post */
  videoPostPage: {
    flex: 1,
    backgroundColor: '#000000',
  },
  videoPostTopBar: {
    height: 52,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 5,
  },
  videoPostIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(40,40,40,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPostPlayerWrap: {
    flex: 1,
    minHeight: 280,
    backgroundColor: '#000000',
    justifyContent: 'center',
  },
  videoPostPlayer: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  videoPostMeta: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
    backgroundColor: '#000000',
  },
  videoPostAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  videoPostAuthorIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  videoPostAuthorText: {
    flex: 1,
    minWidth: 0,
  },
  videoPostName: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  videoPostHandle: {
    color: '#8B98A5',
    fontSize: 13,
    marginTop: 2,
  },
  videoPostCaption: {
    color: '#FFFFFF',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 16,
  },
  videoPostActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  videoPostActionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: 'rgba(45,45,45,0.95)',
  },
  videoPostActionCount: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    minWidth: 4,
  },

  /* X-style post menu bottom sheet */
  menuBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  menuSheet: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 8,
    paddingBottom: 18,
    paddingHorizontal: 6,
    maxHeight: '72%',
  },
  menuHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#888',
    marginBottom: 6,
    opacity: 0.45,
  },
  menuTitle: {
    fontSize: 15,
    fontWeight: '800',
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  menuRowLast: {
    borderBottomWidth: 0,
  },
  menuRowText: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  menuCancel: {
    marginTop: 6,
    marginHorizontal: 8,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(128,128,128,0.18)',
  },
  menuCancelText: {
    fontSize: 15,
    fontWeight: '800',
  },
  pinnedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 0,
  },
  pinnedBannerText: {
    fontSize: 12,
    fontWeight: '700',
  },
  activityHeader: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  activityCloseBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  activityPostCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  activityMetricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 14,
    marginBottom: 28,
  },
  activityMetricItem: {
    alignItems: 'center',
    gap: 6,
    minWidth: 56,
  },
  activityMetricCount: {
    fontSize: 14,
    fontWeight: '700',
  },
  activityStatBlock: {
    marginBottom: 22,
  },
  activityStatLabel: {
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 4,
  },
  activityStatValue: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  activityStatValueSm: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  activityStatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  activityStatCell: {
    width: '50%',
    marginBottom: 22,
  },
  editModalWrap: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  editModalCard: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingBottom: 30,
    minHeight: 280,
  },
  editModalHeader: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  editModalTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  editModalInput: {
    minHeight: 160,
    paddingHorizontal: 16,
    paddingTop: 8,
    fontSize: 17,
    lineHeight: 24,
    textAlignVertical: 'top',
  },
});

