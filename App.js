/**
 * PornhubX — Adult Digital Content Marketplace
 * Domain: pornhubx.live
 *
 * - 18+ age gate, public browse
 * - Profile menu (Pornhub-style drawer) — no email shown
 * - Home: videos by creators
 * - Products tab (Photos removed); Premium tab removed → Membership only
 * - PRO membership: publish videos to profile + Home
 * - PLUS or PRO: list products from profile + Products page
 * - Phase 3: create product/video listings
 * - Phase 4: crypto checkout — create purchase, platform pay address, 80/20 split, status pending→paid
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import AuthScreen from './AuthScreen';
import { api } from './api';

const SCREEN_W = Dimensions.get('window').width;

const ORANGE = '#FF6B00';
const ORANGE_DIM = 'rgba(255,107,0,0.15)';
const BLACK = '#0A0A0A';
const SURFACE = '#121212';
const CARD = '#1A1A1A';
const BORDER = '#2A2A2A';
const TEXT = '#FFFFFF';
const MUTED = '#9CA3AF';
const SUCCESS = '#22C55E';
const DANGER = '#EF4444';
const BLUE = '#1D9BF0';
const SHARE_ORIGIN = 'https://pornhubx.live';

function formatPrice(amount, currency = 'USD') {
  const n = Number(amount) || 0;
  if (currency === 'USD') return `$${n.toFixed(2)}`;
  return `${n.toFixed(4)} ${currency}`;
}

function setWebPath(path) {
  if (typeof window === 'undefined' || !window.history?.pushState) return;
  try {
    const next = path && path !== '/' ? path : '/';
    if (window.location.pathname !== next) {
      window.history.pushState({ pornhubx: true }, '', next);
    }
  } catch (_) {}
}

const AGE_KEY = 'pornhubx_age_confirmed';
function getAgeConfirmed() {
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem(AGE_KEY) === '1';
    }
  } catch (_) {}
  return false;
}
function setAgeConfirmed() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AGE_KEY, '1');
    }
  } catch (_) {}
}

/** Membership helpers — Pro = video publish; Plus or Pro = products */
function isCreator(user) {
  return user && (user.role === 'creator' || user.role === 'admin');
}
function hasPro(user) {
  if (!user) return false;
  const m = (user.membership || user.membership_tier || user.plan || '').toLowerCase();
  return m === 'pro' || m === 'plus_pro' || !!user.pro_verified || !!user.bro_verified;
}
function hasPlus(user) {
  if (!user) return false;
  const m = (user.membership || user.membership_tier || user.plan || '').toLowerCase();
  return m === 'plus' || m === 'pro' || m === 'plus_pro' || !!user.plus_verified || hasPro(user);
}
function canPublishVideo(user) {
  return isCreator(user) && hasPro(user);
}
function canListProducts(user) {
  return isCreator(user) && hasPlus(user);
}

function Icon({ name, size = 22, color }) {
  return <Ionicons name={name} size={size} color={color || TEXT} />;
}

function Avatar({ name, size = 42, uri }) {
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: CARD,
          borderWidth: 1,
          borderColor: BORDER,
        }}
      />
    );
  }
  const initials = (name || 'P')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#2A1A0A',
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: BORDER,
      }}
    >
      <Text style={{ color: ORANGE, fontWeight: '800', fontSize: size * 0.34 }}>
        {initials}
      </Text>
    </View>
  );
}

function Badge({ label, color = ORANGE }) {
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: color === ORANGE ? ORANGE_DIM : 'rgba(29,155,240,0.15)',
        borderWidth: 1,
        borderColor:
          color === ORANGE ? 'rgba(255,107,0,0.35)' : 'rgba(29,155,240,0.35)',
      }}
    >
      <Text style={{ color, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 }}>
        {label}
      </Text>
    </View>
  );
}

/** Circular scalloped-style subscription badge — orange PLUS, blue PRO */
function VerifiedBadge({ plan, size = 18 }) {
  if (!plan || (plan !== 'plus' && plan !== 'pro')) return null;
  const color = plan === 'plus' ? ORANGE : BLUE;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: color,
        // outer "scallop" ring
        shadowColor: color,
        shadowOpacity: 0.9,
        shadowRadius: 3,
        elevation: 3,
      }}
    >
      <View
        style={{
          width: size * 0.72,
          height: size * 0.72,
          borderRadius: size * 0.36,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1.5,
          borderColor: '#000',
        }}
      >
        <Ionicons name="checkmark" size={size * 0.55} color="#000" style={{ fontWeight: '900' }} />
      </View>
    </View>
  );
}

function membershipPlan(user) {
  if (!user) return null;
  if (hasPro(user)) return 'pro';
  if (hasPlus(user)) return 'plus';
  return null;
}

function PrimaryButton({ title, onPress, disabled, style, loading }) {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled || loading}
      style={[styles.primaryBtn, (disabled || loading) && { opacity: 0.5 }, style]}
    >
      {loading ? (
        <ActivityIndicator color="#000" />
      ) : (
        <Text style={styles.primaryBtnText}>{title}</Text>
      )}
    </TouchableOpacity>
  );
}

function OutlineButton({ title, onPress, style }) {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      style={[styles.outlineBtn, style]}
    >
      <Text style={styles.outlineBtnText}>{title}</Text>
    </TouchableOpacity>
  );
}

function AgeGate({ onConfirm, onExit }) {
  return (
    <SafeAreaView style={styles.ageGate}>
      <StatusBar barStyle="light-content" backgroundColor={BLACK} />
      <View style={styles.ageGateInner}>
        <View style={styles.logoMarkLarge}>
          <Text style={styles.logoLetterLarge}>PX</Text>
        </View>
        <Text style={styles.ageTitle}>PornhubX</Text>
        <Text style={styles.ageSubtitle}>Adult Digital Content Marketplace</Text>
        <View style={styles.ageWarningBox}>
          <Icon name="warning-outline" size={28} color={ORANGE} />
          <Text style={styles.ageWarningTitle}>18+ Only</Text>
          <Text style={styles.ageWarningText}>
            This website contains adult content for adults aged 18 or older (or
            higher where required by law). By entering you confirm you are of
            legal age.
          </Text>
        </View>
        <PrimaryButton
          title="I am 18 or older — Enter"
          onPress={onConfirm}
          style={{ width: '100%', marginTop: 28 }}
        />
        <OutlineButton title="Exit" onPress={onExit} style={{ width: '100%', marginTop: 12 }} />
      </View>
    </SafeAreaView>
  );
}


function useVideoThumb(url) {
  const [thumb, setThumb] = React.useState(null);
  React.useEffect(() => {
    if (!url || Platform.OS !== 'web') {
      setThumb(null);
      return;
    }
    let cancelled = false;
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const capture = () => {
      try {
        if (cancelled || !v.videoWidth) return;
        const c = document.createElement('canvas');
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        const data = c.toDataURL('image/jpeg', 0.72);
        if (!cancelled) setThumb(data);
      } catch (_) {}
    };
    v.addEventListener('loadeddata', () => {
      try {
        if (v.currentTime < 0.05) v.currentTime = 0.25;
        else capture();
      } catch (_) {
        capture();
      }
    });
    v.addEventListener('seeked', capture);
    v.src = url;
    return () => {
      cancelled = true;
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch (_) {}
    };
  }, [url]);
  return thumb;
}

function mediaUrl(product) {
  if (!product) return null;
  if (product.thumbnail_url) return product.thumbnail_url;
  if (product.preview_url) return product.preview_url;
  if (product.media_url) return product.media_url;
  if (product.thumbnail_key) {
    const k = product.thumbnail_key;
    if (k.startsWith('http')) return k;
    return `${SHARE_ORIGIN}/media/${k}`;
  }
  if (product.preview_key) {
    const k = product.preview_key;
    if (k.startsWith('http')) return k;
    return `${SHARE_ORIGIN}/media/${k}`;
  }
  return null;
}

function ProductCard({ product, onPress }) {
  const thumb = mediaUrl(product);
  const showPrice =
    product.product_type !== 'video' && Number(product.price) > 0;
  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => onPress?.(product)}
      style={styles.productCard}
    >
      <View style={styles.productThumbWrap}>
        {thumb ? (
          <Image source={{ uri: thumb }} style={styles.productThumb} />
        ) : (
          <View style={[styles.productThumb, styles.productThumbPlaceholder]}>
            <Icon
              name={product.product_type === 'video' ? 'videocam' : 'cube'}
              size={28}
              color={MUTED}
            />
          </View>
        )}
        {product.product_type === 'video' && (
          <View style={styles.playBadge}>
            <Icon name="play" size={14} color="#fff" />
          </View>
        )}
        {showPrice ? (
          <View style={styles.priceBadge}>
            <Text style={styles.priceBadgeText}>
              {formatPrice(product.price, product.currency)}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={styles.productMeta}>
        <Text numberOfLines={2} style={styles.productTitle}>
          {product.title || 'Untitled'}
        </Text>
        <Text numberOfLines={1} style={styles.productCreator}>
          {product.creator_username
            ? `@${product.creator_username}`
            : product.creator_name || 'Creator'}
        </Text>
        {Array.isArray(product.sizes) && product.sizes.length > 0 ? (
          <Text numberOfLines={1} style={styles.sizeLine}>
            Sizes: {product.sizes.join(' · ')}
          </Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

/** Pornhub-style full-width video row for Home / Videos / profile */




function VideoRow({ product, onPlay, onCreator }) {
  const media = mediaUrl(product);
  const thumb = useVideoThumb(media);
  const views = product.views_count ?? product.view_count ?? 0;
  const creatorName =
    (product.creator_name && String(product.creator_name).trim()) ||
    (product.display_name && String(product.display_name).trim()) ||
    (product.creator_username && String(product.creator_username).trim()) ||
    (product.username && String(product.username).trim()) ||
    'Creator';
  const handle =
    product.creator_username || product.username
      ? `@${String(product.creator_username || product.username).replace(/^@/, '')}`
      : '';

  const cardRef = React.useRef(null);
  const videoRef = React.useRef(null);
  const [inView, setInView] = React.useState(false);
  const [previewing, setPreviewing] = React.useState(false);

  React.useEffect(() => {
    if (Platform.OS !== 'web' || !media) return undefined;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const obs = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setInView(!!entry?.isIntersecting && entry.intersectionRatio > 0.45);
      },
      { threshold: [0, 0.45, 0.7] }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, [media]);

  React.useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = videoRef.current;
    if (!el) return;
    let cancelled = false;
    (async () => {
      try {
        if (inView) {
          el.muted = true;
          el.playsInline = true;
          const p = el.play();
          if (p && p.then) await p;
          if (!cancelled) setPreviewing(true);
        } else {
          el.pause();
          if (!cancelled) setPreviewing(false);
        }
      } catch (_) {
        if (!cancelled) setPreviewing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [inView, media]);

  const openWatchPage = () => {
    try {
      videoRef.current?.pause?.();
    } catch (_) {}
    onPlay?.(product);
  };

  return (
    <View style={styles.videoRow} ref={cardRef}>
      <TouchableOpacity
        activeOpacity={0.95}
        onPress={openWatchPage}
        style={styles.videoRowThumb}
      >
        {thumb && !previewing ? (
          <Image
            source={{ uri: thumb }}
            style={styles.videoRowImage}
            resizeMode="cover"
          />
        ) : null}
        {media && Platform.OS === 'web' ? (
          <video
            ref={(node) => {
              videoRef.current = node;
            }}
            src={media}
            muted
            loop
            playsInline
            preload="metadata"
            crossOrigin="anonymous"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              backgroundColor: '#1a1a1a',
              position: thumb && !previewing ? 'absolute' : 'relative',
              opacity: previewing || !thumb ? 1 : 0,
              borderRadius: 10,
            }}
          />
        ) : !thumb && media ? (
          <Image source={{ uri: media }} style={styles.videoRowImage} />
        ) : !thumb ? (
          <View style={[styles.videoRowImage, styles.productThumbPlaceholder]}>
            <Icon name="videocam" size={40} color={MUTED} />
          </View>
        ) : null}
      </TouchableOpacity>

      {/* Name line under video — no badge (stable layout) */}
      <TouchableOpacity
        onPress={() =>
          onCreator?.({
            id: product.creator_id,
            username: product.creator_username || product.username,
            display_name: product.creator_name || product.display_name,
          })
        }
        style={{ marginTop: 10, paddingHorizontal: 2 }}
      >
        <Text numberOfLines={1} style={styles.videoRowMeta}>
          <Text style={{ color: ORANGE, fontWeight: '800' }}>{creatorName}</Text>
          {handle ? (
            <Text style={{ color: MUTED }}>{`  ${handle}`}</Text>
          ) : null}
          <Text style={{ color: MUTED }}>{`  ·  ${views} views`}</Text>
        </Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={openWatchPage}>
        <Text numberOfLines={2} style={styles.videoRowTitle}>
          {product.title || 'Untitled'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function CreatorCard({ creator, onPress }) {
  return (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => onPress?.(creator)}
      style={styles.creatorCard}
    >
      <Avatar
        name={creator.display_name || creator.username}
        uri={creator.avatar_url}
        size={64}
      />
      <Text numberOfLines={1} style={styles.creatorName}>
        {creator.display_name || creator.username}
      </Text>
      <Text numberOfLines={1} style={styles.creatorHandle}>
        @{creator.username}
      </Text>
      <View style={styles.creatorBadges}>
        {creator.plus_verified ? <Badge label="PLUS" color={ORANGE} /> : null}
        {creator.bro_verified || hasPro(creator) ? (
          <Badge label="PRO" color={BLUE} />
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

export default function App() {
  const [ageConfirmed, setAgeConfirmedState] = useState(false);
  const [ageChecked, setAgeChecked] = useState(false);

  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [authVisible, setAuthVisible] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [menuOpen, setMenuOpen] = useState(false);

  const [screen, setScreen] = useState('Home');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [creators, setCreators] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedCreator, setSelectedCreator] = useState(null);

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutProduct, setCheckoutProduct] = useState(null);
  const [checkoutNetwork, setCheckoutNetwork] = useState('SOL');
  const [checkoutStatus, setCheckoutStatus] = useState('idle');
  const [checkoutOrderId, setCheckoutOrderId] = useState(null);
  const [checkoutSize, setCheckoutSize] = useState(null);
  const [checkoutTxHash, setCheckoutTxHash] = useState('');
  const [checkoutSplit, setCheckoutSplit] = useState(null);
  const [fullscreenVideo, setFullscreenVideo] = useState(null); // url
  const [myWallet, setMyWallet] = useState(null);

  const [dashTitle, setDashTitle] = useState('');
  const [dashPrice, setDashPrice] = useState('9.99');
  const [dashType, setDashType] = useState('video');
  const [dashDesc, setDashDesc] = useState('');
  const [dashSaving, setDashSaving] = useState(false);
  const [uploadPct, setUploadPct] = useState(null);
  const [myProducts, setMyProducts] = useState([]);
  const [dashMsg, setDashMsg] = useState('');
  const [dashMediaUri, setDashMediaUri] = useState(null);
  const [dashMediaKind, setDashMediaKind] = useState(null);
  const [dashMediaMime, setDashMediaMime] = useState(null); // video | image
  const [dashSizes, setDashSizes] = useState([]); // for bundle/product apparel
  const [profileTab, setProfileTab] = useState('videos'); // videos | products | collections
  const [subscribedIds, setSubscribedIds] = useState({});

  const scrollRef = useRef(null);

  useEffect(() => {
    setAgeConfirmedState(getAgeConfirmed());
    setAgeChecked(true);
    (async () => {
      try {
        if (!api.me) return;
        const data = await api.me();
        if (data?.user) {
          setUser(data.user);
          setSession({ token: true, user_id: data.user.id });
          if (api.getMyWallet) {
            api.getMyWallet().then((d) => setMyWallet(d?.wallet || d)).catch(() => {});
          }
        }
      } catch (_) {}
    })();
  }, []);

  const loadPublicData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, catRes, creatorRes] = await Promise.allSettled([
        api.getProducts?.(48) ?? Promise.resolve({ products: [] }),
        api.getCategories?.() ?? Promise.resolve({ categories: [] }),
        api.getCreators?.(40) ?? Promise.resolve({ creators: [] }),
      ]);
      if (prodRes.status === 'fulfilled') {
        let list = prodRes.value?.products || prodRes.value || [];
        list = Array.isArray(list) ? list : [];
        list = list.map((p) => {
          if (Array.isArray(p.sizes)) return p;
          if (typeof p.sizes === 'string') {
            try { return { ...p, sizes: JSON.parse(p.sizes) }; } catch (_) {}
          }
          if (typeof p.description === 'string' && p.description.includes('__SIZES__:')) {
            try {
              const raw = p.description.split('__SIZES__:')[1].trim();
              const sizes = JSON.parse(raw);
              const description = p.description.split('__SIZES__:')[0].trim();
              return { ...p, sizes, description };
            } catch (_) {}
          }
          return p;
        });
        setProducts(list);
      }
      if (catRes.status === 'fulfilled') {
        const list = catRes.value?.categories || catRes.value || [];
        setCategories(Array.isArray(list) ? list : []);
      }
      if (creatorRes.status === 'fulfilled') {
        const list = creatorRes.value?.creators || creatorRes.value || [];
        setCreators(Array.isArray(list) ? list : []);
      }
    } catch (e) {
      console.log('loadPublicData', e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (ageConfirmed) loadPublicData();
  }, [ageConfirmed, loadPublicData]);

  const handleDeleteMyProduct = async (product) => {
    if (!product?.id) return;
    const ok =
      typeof window !== 'undefined' && window.confirm
        ? window.confirm(`Delete "${product.title || 'this video'}"? This cannot be undone.`)
        : true;
    if (!ok) return;
    try {
      if (!api.deleteProduct) {
        throw new Error('Delete API missing. Deploy latest api.js + worker.');
      }
      await api.deleteProduct(product.id);
      setMyProducts((prev) => prev.filter((x) => x.id !== product.id));
      setProducts((prev) => prev.filter((x) => x.id !== product.id));
      Alert.alert('Deleted', 'Removed from your profile and catalog.');
    } catch (e) {
      Alert.alert('Delete failed', e?.message || 'Could not delete');
    }
  };

  const loadMyProducts = useCallback(async () => {
    try {
      if (!api.getMyProducts) return;
      const data = await api.getMyProducts();
      setMyProducts(data?.products || []);
    } catch (e) {
      console.log('myProducts', e?.message);
    }
  }, []);

  useEffect(() => {
    if (
      (screen === 'Dashboard' || screen === 'MyProfile') &&
      isCreator(user)
    ) {
      loadMyProducts();
    }
  }, [screen, user, loadMyProducts]);

  const onRefresh = () => {
    setRefreshing(true);
    loadPublicData();
    if (isCreator(user)) loadMyProducts();
  };

  const handleAgeConfirm = () => {
    setAgeConfirmed();
    setAgeConfirmedState(true);
  };
  const handleAgeExit = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.href = 'https://www.google.com';
    } else {
      Alert.alert('Exit', 'You must be 18 or older to use PornhubX.');
    }
  };

  const openAuth = (mode = 'login') => {
    setMenuOpen(false);
    setAuthMode(mode);
    setAuthVisible(true);
  };

  const handleAuthSuccess = (sessionData, userData) => {
    setSession(sessionData);
    setUser(userData);
    setAuthVisible(false);
    setMenuOpen(false);
    if (api.getMyWallet) {
      api.getMyWallet().then((d) => setMyWallet(d?.wallet || d)).catch(() => {});
    }
    if (userData && isCreator(userData)) {
      setScreen('MyProfile');
      setWebPath('/me');
    }
  };

  const handleLogout = async () => {
    try {
      if (api.logout) await api.logout();
    } catch (_) {}
    setSession(null);
    setUser(null);
    setMenuOpen(false);
    setScreen('Home');
    setWebPath('/');
  };

  const go = (next, path) => {
    setScreen(next);
    setMenuOpen(false);
    if (path) setWebPath(path);
    try {
      scrollRef.current?.scrollTo?.({ y: 0, animated: false });
    } catch (_) {}
  };

  const openProduct = async (product) => {
    setSelectedProduct(product);
    go('Product', `/product/${product.id}`);
    try {
      if (product?.id && api.getProduct) {
        const data = await api.getProduct(product.id);
        if (data?.product) setSelectedProduct(data.product);
      }
    } catch (_) {}
  };

  const playVideoFull = (product) => {
    const url = mediaUrl(product);
    if (!url) {
      Alert.alert('Video', 'No media file available for this video yet.');
      return;
    }
    setSelectedProduct(product);
    setFullscreenVideo(url);
    go('VideoWatch', `/watch/${product.id}`);
  };

  const openCreator = async (creator) => {
    setSelectedCreator(creator);
    go('CreatorProfile', `/creator/${creator.username || creator.id}`);
    try {
      if (creator?.username && api.getCreator) {
        const data = await api.getCreator(creator.username);
        if (data?.creator) setSelectedCreator(data.creator);
      }
    } catch (_) {}
  };

  const openMyProfile = () => {
    setMenuOpen(false);
    if (!user) {
      openAuth('login');
      return;
    }
    if (isCreator(user)) {
      go('MyProfile', '/me');
    } else {
      go('Account', '/account');
    }
  };

  const refreshWallet = async () => {
    try {
      if (!api.getMyWallet) return;
      const d = await api.getMyWallet();
      setMyWallet(d?.wallet || d);
    } catch (_) {}
  };

  const startPurchase = async (product) => {
    if (!session || !user) {
      openAuth('login');
      return;
    }
    if (Number(product.price) <= 0) {
      Alert.alert('Free item', 'No payment required.');
      return;
    }
    setCheckoutProduct(product);
    setCheckoutStatus('ready');
    setCheckoutOrderId(null);
    setCheckoutSplit({
      amount: Number(product.price) || 0,
      creator_amount: Math.round(Number(product.price) * 0.8 * 100) / 100,
      platform_fee: Math.round(Number(product.price) * 0.2 * 100) / 100,
    });
    setCheckoutOpen(true);
    await refreshWallet();
  };

  /** Pay with PornhubX wallet balance — 80% seller / 20% platform */
  const payWithWalletBalance = async () => {
    if (!checkoutProduct) return;
    if (
      Array.isArray(checkoutProduct.sizes) &&
      checkoutProduct.sizes.length > 0 &&
      !checkoutSize
    ) {
      Alert.alert('Size', 'Select a size first.');
      return;
    }
    try {
      setCheckoutStatus('paying');
      const data = await api.createPurchase({
        product_id: checkoutProduct.id,
        size: checkoutSize || undefined,
      });
      if (data?.purchase?.id) setCheckoutOrderId(data.purchase.id);
      if (data?.purchase) {
        setCheckoutSplit({
          platform_fee: data.purchase.platform_fee,
          creator_amount: data.purchase.creator_amount,
          amount: data.purchase.amount,
        });
      }
      if (data?.balance_usd != null) {
        setMyWallet((prev) => ({
          ...(prev || {}),
          balance_usd: data.balance_usd,
        }));
      } else {
        await refreshWallet();
      }
      setCheckoutStatus('paid');
      Alert.alert(
        'Purchase complete',
        'Paid from your PornhubX wallet. 80% to creator, 20% to platform.'
      );
    } catch (e) {
      setCheckoutStatus('ready');
      Alert.alert(
        'Payment failed',
        e?.message || 'Deposit to your PornhubX wallet addresses first, then try again.'
      );
      await refreshWallet();
    }
  };

  const buyMembershipPlan = async (plan) => {
    if (!user) {
      openAuth('login');
      return;
    }
    try {
      const data = await api.buyMembership(plan);
      if (data?.user) setUser(data.user);
      if (data?.balance_usd != null) {
        setMyWallet((prev) => ({
          ...(prev || {}),
          balance_usd: data.balance_usd,
        }));
      } else {
        await refreshWallet();
      }
      Alert.alert(
        'Membership active',
        `${String(plan).toUpperCase()} unlocked using wallet balance.`
      );
    } catch (e) {
      Alert.alert(
        'Membership',
        e?.message || 'Not enough balance. Deposit crypto to your PornhubX wallet first.'
      );
      await refreshWallet();
    }
  };

  const pickDashboardMedia = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setDashMsg('Media library permission is required.');
        return;
      }
      // video + collection → video file; bundle → product photos
      const needVideo = dashType === 'video' || dashType === 'collection';
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: needVideo
          ? ImagePicker.MediaTypeOptions.Videos
          : ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setDashMediaUri(asset.uri);
      setDashMediaKind(needVideo ? 'video' : 'image');
      setDashMediaMime(
        asset.mimeType ||
          (needVideo ? 'video/mp4' : 'image/jpeg')
      );
      setDashMsg(needVideo ? 'Video selected.' : 'Photo selected.');
    } catch (e) {
      setDashMsg(e?.message || 'Could not open media picker.');
    }
  };

  const toggleSize = (size) => {
    setDashSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]
    );
  };

  const handleCreateListing = async () => {
    setDashMsg('');
    if (!isCreator(user)) {
      setDashMsg('Creator account required.');
      return;
    }
    const title = dashTitle.trim();
    // Videos are free on feed (no price). Collection / bundle require price.
    const price = dashType === 'video' ? 0 : Number(dashPrice);
    if (!title) {
      setDashMsg('Title is required.');
      return;
    }
    if (dashType !== 'video' && (!Number.isFinite(price) || price < 0)) {
      setDashMsg('Enter a valid price.');
      return;
    }
    if (dashType === 'video' && !canPublishVideo(user)) {
      setDashMsg('PRO membership required to publish videos to Home.');
      return;
    }
    if (dashType !== 'video' && !canListProducts(user)) {
      setDashMsg('PLUS or PRO membership required to list products.');
      return;
    }
    if (!dashMediaUri) {
      setDashMsg(
        dashType === 'video' || dashType === 'collection'
          ? 'Select a video file before publishing.'
          : 'Select a product photo before publishing.'
      );
      return;
    }

    setDashSaving(true);
    setUploadPct(null);
    try {
      const createFn =
        (api && typeof api.createProduct === 'function' && api.createProduct) ||
        null;
      if (!createFn) {
        throw new Error(
          'Publish API missing. Deploy latest api.js + worker, then hard refresh.'
        );
      }

      let thumbnail_key = null;
      let preview_key = null;
      // Upload media to R2 — required (no black cards without file)
      if (!api.uploadMedia) {
        throw new Error('Upload API missing. Deploy latest api.js.');
      }
      const mime =
        dashMediaMime ||
        (dashMediaKind === 'video' ? 'video/mp4' : 'image/jpeg');
      const name =
        dashMediaKind === 'video'
          ? mime.includes('quicktime') || mime.includes('mov')
            ? 'video.mov'
            : 'video.mp4'
          : 'photo.jpg';
      setUploadPct(0);
      const up = await api.uploadMedia(dashMediaUri, name, mime, (pct) =>
        setUploadPct(pct)
      );
      thumbnail_key = up.key || null;
      preview_key = up.key || null;
      if (!thumbnail_key && !preview_key) {
        throw new Error(
          'Upload returned no file key. Check R2 bucket binding (MEDIA) and redeploy worker.'
        );
      }

      await createFn({
        title,
        description: dashDesc.trim(),
        product_type: dashType,
        price,
        currency: 'USD',
        visibility: 'public',
        status: 'active',
        thumbnail_key,
        preview_key,
        sizes: dashType === 'bundle' ? dashSizes : undefined,
      });
      setDashMsg(
        dashType === 'video'
          ? 'Video published — Home, Videos, and your profile.'
          : 'Listing published.'
      );
      setDashTitle('');
      setDashDesc('');
      setDashMediaUri(null);
      setDashMediaKind(null);
      setDashMediaMime(null);
      setDashSizes([]);
      await loadMyProducts();
      await loadPublicData();
    } catch (e) {
      setDashMsg(e?.message || 'Could not create listing.');
    } finally {
      setDashSaving(false);
      setUploadPct(null);
    }
  };

  const videos = products.filter(
    (p) =>
      p.product_type === 'video' &&
      !!(p.thumbnail_key || p.preview_key || p.thumbnail_url || p.media_url)
  );
  const shopProducts = products.filter((p) => p.product_type === 'bundle' || p.product_type === 'photo');
  const collectionProducts = products.filter((p) => p.product_type === 'collection');

  // ── Header ───────────────────────────────────────────────────────────────
  const renderHeader = () => (
    <View style={styles.headerWrap}>
      <View style={styles.headerTop}>
        <TouchableOpacity
          style={styles.logoRow}
          onPress={() => go('Home', '/')}
          activeOpacity={0.85}
        >
          <View style={styles.logoMark}>
            <Text style={styles.logoLetter}>PX</Text>
          </View>
          <Text style={styles.logoText}>PornhubX</Text>
        </TouchableOpacity>

        <View style={styles.headerActions}>
          {isCreator(user) ? (
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => go('Dashboard', '/dashboard')}
            >
              <Icon name="cloud-upload-outline" size={22} color={ORANGE} />
            </TouchableOpacity>
          ) : null}

          {user ? (
            <TouchableOpacity
              style={styles.headerAvatarBtn}
              onPress={() => setMenuOpen(true)}
            >
              <Avatar
                name={user.display_name || user.username}
                uri={user.avatar_url}
                size={32}
              />
            </TouchableOpacity>
          ) : (
            <>
              <TouchableOpacity
                style={styles.headerTextBtn}
                onPress={() => openAuth('login')}
              >
                <Text style={styles.headerTextBtnLabel}>Login</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.headerPrimaryBtn}
                onPress={() => openAuth('register')}
              >
                <Text style={styles.headerPrimaryBtnLabel}>Sign up</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>

      <View style={styles.headerSearchRow}>
        <View style={styles.headerSearch}>
          <Icon name="search" size={16} color={MUTED} />
          <TextInput
            style={styles.headerSearchInput}
            placeholder="Search creators, videos, products…"
            placeholderTextColor={MUTED}
            value={searchText}
            onChangeText={setSearchText}
            onSubmitEditing={() => go('Search', '/search')}
            returnKeyType="search"
          />
        </View>
      </View>
    </View>
  );

  // ── Pornhub-style profile menu ───────────────────────────────────────────
  const renderMenu = () => {
    if (!menuOpen) return null;
    return (
      <Modal visible animationType="fade" transparent onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.menuBackdrop}>
          <TouchableOpacity
            style={styles.menuDismiss}
            activeOpacity={1}
            onPress={() => setMenuOpen(false)}
          />
          <View style={styles.menuSheet}>
            <View style={styles.menuHeader}>
              <TouchableOpacity onPress={() => setMenuOpen(false)}>
                <Icon name="close" size={26} color={ORANGE} />
              </TouchableOpacity>
              <Text style={styles.menuBrand}>
                Porn<Text style={{ color: ORANGE }}>hub</Text>X
              </Text>
            </View>

            {user ? (
              <TouchableOpacity style={styles.menuProfile} onPress={openMyProfile}>
                <Avatar
                  name={user.display_name || user.username}
                  uri={user.avatar_url}
                  size={48}
                />
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={styles.menuName}>
                    {user.display_name || user.username}
                  </Text>
                  <Text style={styles.menuSeeProfile}>
                    {isCreator(user) ? 'See your creator profile' : 'See your profile'}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <View style={styles.menuProfile}>
                <Text style={styles.menuName}>Guest</Text>
              </View>
            )}

            {isCreator(user) && !hasPro(user) ? (
              <TouchableOpacity
                style={styles.menuPromo}
                onPress={() => go('Membership', '/membership')}
              >
                <Icon name="ribbon" size={18} color={BLUE} />
                <Text style={styles.menuPromoText}>
                  Upgrade to PRO to publish videos on Home
                </Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.menuIconsRow}>
              <TouchableOpacity
                style={styles.menuIconItem}
                onPress={() => go('Notifications', '/notifications')}
              >
                <View style={styles.menuIconCircle}>
                  <Icon name="notifications-outline" size={22} color={TEXT} />
                </View>
                <Text style={styles.menuIconLabel}>Notifications</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.menuIconItem}
                onPress={() => go('Messages', '/messages')}
              >
                <View style={styles.menuIconCircle}>
                  <Icon name="chatbubble-outline" size={22} color={TEXT} />
                </View>
                <Text style={styles.menuIconLabel}>Inbox</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.menuIconItem}
                onPress={() => {
                  if (!isCreator(user)) {
                    openAuth('creator');
                    return;
                  }
                  go('Dashboard', '/dashboard');
                }}
              >
                <View style={styles.menuIconCircle}>
                  <Icon name="cloud-upload-outline" size={22} color={TEXT} />
                </View>
                <Text style={styles.menuIconLabel}>Upload</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.menuGrid}>
              <TouchableOpacity
                style={styles.menuTile}
                onPress={() => go('Membership', '/membership')}
              >
                <Icon name="card-outline" size={20} color={TEXT} />
                <Text style={styles.menuTileText}>Subscriptions</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.menuTile}
                onPress={() => go('Library', '/library')}
              >
                <Icon name="heart-outline" size={20} color={TEXT} />
                <Text style={styles.menuTileText}>Favorites</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                if (typeof refreshWallet === 'function') refreshWallet();
                go('Wallet', '/wallet');
              }}
            >
              <Icon name="wallet-outline" size={20} color={ORANGE} />
              <Text style={styles.menuRowText}>Wallet</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.menuRow}
              onPress={() => {
                setMenuOpen(false);
                go('Account', '/account');
              }}
            >
              <Icon name="settings-outline" size={20} color={TEXT} />
              <Text style={styles.menuRowText}>Settings</Text>
            </TouchableOpacity>

            {isCreator(user) ? (
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => go('Dashboard', '/dashboard')}
              >
                <Icon name="grid-outline" size={20} color={ORANGE} />
                <Text style={[styles.menuRowText, { color: ORANGE }]}>
                  Creator dashboard
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => openAuth('creator')}
              >
                <Icon name="ribbon-outline" size={20} color={BLUE} />
                <Text style={[styles.menuRowText, { color: BLUE }]}>
                  Become a creator
                </Text>
              </TouchableOpacity>
            )}

            {user ? (
              <TouchableOpacity style={styles.menuLogout} onPress={handleLogout}>
                <Icon name="log-out-outline" size={20} color={MUTED} />
                <Text style={styles.menuLogoutText}>Log Out</Text>
              </TouchableOpacity>
            ) : (
              <PrimaryButton
                title="Log in"
                onPress={() => openAuth('login')}
                style={{ marginTop: 20 }}
              />
            )}
          </View>
        </View>
      </Modal>
    );
  };

  const NAV_ITEMS = [
    { key: 'Home', label: 'Home', path: '/' },
    { key: 'Videos', label: 'Videos', path: '/videos' },
    { key: 'Products', label: 'Products', path: '/products' },
    { key: 'Categories', label: 'Categories', path: '/categories' },
    { key: 'Collections', label: 'Collections', path: '/collections' },
    { key: 'Creators', label: 'Creators', path: '/creators' },
    { key: 'Explore', label: 'Explore', path: '/explore' },
    { key: 'Membership', label: 'Membership', path: '/membership' },
  ];

  const renderMainNav = () => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.mainNav}
      contentContainerStyle={styles.mainNavContent}
    >
      {NAV_ITEMS.map((item) => {
        const active = screen === item.key;
        return (
          <TouchableOpacity
            key={item.key}
            style={[styles.navItem, active && styles.navItemActive]}
            onPress={() => go(item.key, item.path)}
          >
            <Text style={[styles.navItemText, active && styles.navItemTextActive]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );

  const renderProductGrid = (list) => (
    <View style={styles.productGrid}>
      {list.map((p) => (
        <ProductCard key={p.id} product={p} onPress={openProduct} />
      ))}
    </View>
  );

  const renderHome = () => (
    <View style={styles.page}>
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Latest videos</Text>
          <TouchableOpacity onPress={() => go('Videos', '/videos')}>
            <Text style={styles.sectionLink}>See all</Text>
          </TouchableOpacity>
        </View>
        {loading ? (
          <ActivityIndicator color={ORANGE} />
        ) : videos.length === 0 ? (
          <Text style={styles.emptyText}>
            No public videos yet. Creators with PRO can publish from Dashboard.
          </Text>
        ) : (
          <View>
            {videos.map((p) => (
              <VideoRow key={p.id} product={p} onPlay={playVideoFull} onCreator={openCreator} />
            ))}
          </View>
        )}
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Top creators</Text>
          <TouchableOpacity onPress={() => go('Creators', '/creators')}>
            <Text style={styles.sectionLink}>See all</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {[...creators]
            .sort((a, b) => {
              const sa = Number(a.subscriber_count || a.followers_count || 0);
              const sb = Number(b.subscriber_count || b.followers_count || 0);
              if (sb !== sa) return sb - sa;
              const pa = hasPro(a) ? 2 : hasPlus(a) ? 1 : 0;
              const pb = hasPro(b) ? 2 : hasPlus(b) ? 1 : 0;
              return pb - pa;
            })
            .map((c) => (
              <View key={c.id} style={{ marginRight: 10 }}>
                <CreatorCard creator={c} onPress={openCreator} />
              </View>
            ))}
        </ScrollView>
      </View>
    </View>
  );

  const renderProductList = (filterFn, title, asVideoFeed = false) => {
    const list = products.filter(filterFn);
    return (
      <View style={styles.page}>
        <Text style={styles.pageTitle}>{title}</Text>
        {list.length === 0 ? (
          <Text style={styles.emptyText}>Nothing here yet.</Text>
        ) : asVideoFeed ? (
          <View>
            {list.map((p) => (
              <VideoRow key={p.id} product={p} onPlay={playVideoFull} onCreator={openCreator} />
            ))}
          </View>
        ) : (
          renderProductGrid(list)
        )}
      </View>
    );
  };

  const renderProduct = () => {
    const p = selectedProduct;
    if (!p) {
      return (
        <View style={styles.page}>
          <Text style={styles.emptyText}>Product not found.</Text>
        </View>
      );
    }
    const thumb =
      p.thumbnail_url ||
      p.preview_url ||
      (p.thumbnail_key ? `${SHARE_ORIGIN}/media/${p.thumbnail_key}` : null);
    return (
      <View style={styles.page}>
        <TouchableOpacity
          style={styles.backRow}
          onPress={() => go('Home', '/')}
        >
          <Icon name="arrow-back" size={20} color={TEXT} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <View style={styles.productDetailMedia}>
          {thumb && p.product_type === 'video' && Platform.OS === 'web' ? (
            <div style={{ width: '100%', height: '100%', background: '#000', position: 'relative' }}>
              <video
                src={thumb}
                muted
                playsInline
                preload="metadata"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <TouchableOpacity
                style={styles.videoRowPlayCenter}
                onPress={() => playVideoFull(p)}
              >
                <View style={styles.videoRowPlayCircle}>
                  <Icon name="play" size={32} color="#fff" />
                </View>
              </TouchableOpacity>
            </div>
          ) : thumb ? (
            <Image source={{ uri: thumb }} style={styles.productDetailImage} />
          ) : (
            <View
              style={[
                styles.productDetailImage,
                { alignItems: 'center', justifyContent: 'center' },
              ]}
            >
              <Icon name="image-outline" size={40} color={MUTED} />
            </View>
          )}
        </View>
        <Text style={styles.productDetailTitle}>{p.title}</Text>
        <TouchableOpacity
          onPress={() =>
            p.creator_username &&
            openCreator({
              username: p.creator_username,
              display_name: p.creator_name,
            })
          }
        >
          <Text style={styles.productDetailCreator}>
            @{p.creator_username || 'creator'}
          </Text>
        </TouchableOpacity>
        <View style={styles.productDetailMeta}>
          <Text style={styles.productDetailPrice}>
            {formatPrice(p.price, p.currency)}
          </Text>
          <Badge label={(p.product_type || 'item').toUpperCase()} />
        </View>
        {p.description ? (
          <Text style={styles.productDetailDesc}>{p.description}</Text>
        ) : null}
        {p.product_type === 'video' || Number(p.price) === 0 ? (
          <PrimaryButton
            title="Play full screen"
            onPress={() => playVideoFull(p)}
            style={{ marginTop: 20 }}
          />
        ) : (
          <>
            <PrimaryButton
              title="Buy with crypto"
              onPress={() => startPurchase(p)}
              style={{ marginTop: 20 }}
            />
            <Text style={styles.checkoutHint}>
              Pay platform wallet. Access unlocks after on-chain verification.
              80% creator / 20% platform.
            </Text>
          </>
        )}
        {Array.isArray(p.sizes) && p.sizes.length > 0 ? (
          <Text style={[styles.productDetailDesc, { marginTop: 10 }]}>
            Sizes: {p.sizes.join(' · ')}
          </Text>
        ) : null}
      </View>
    );
  };

  const renderCreatorProfile = () => {
    const c = selectedCreator;
    if (!c) {
      return (
        <View style={styles.page}>
          <Text style={styles.emptyText}>Creator not found.</Text>
        </View>
      );
    }
    const theirVideos = products.filter(
      (p) =>
        p.product_type === 'video' &&
        (p.creator_username === c.username || p.creator_id === c.id)
    );
    const theirProducts = products.filter(
      (p) =>
        (p.product_type === 'photo' || p.product_type === 'bundle') &&
        (p.creator_username === c.username || p.creator_id === c.id)
    );
    const theirCollections = products.filter(
      (p) =>
        p.product_type === 'collection' &&
        (p.creator_username === c.username || p.creator_id === c.id)
    );
    const totalVideos = theirVideos.length;
    const totalSubs = Number(c.subscriber_count || c.followers_count || 0);
    const totalViews = Number(c.views_count || c.total_views || 0);
    const isSubbed = !!subscribedIds[c.id || c.username];
    const plan = membershipPlan(c);

    const toggleSubscribe = () => {
      if (!user) {
        openAuth('login');
        return;
      }
      const key = c.id || c.username;
      setSubscribedIds((prev) => ({ ...prev, [key]: !prev[key] }));
      // Backend subscribe endpoint can be wired later; UI is ready (Phase 5)
    };

    const openMessage = () => {
      if (!user) {
        openAuth('login');
        return;
      }
      go('Messages', '/messages');
    };

    return (
      <View style={styles.page}>
        <TouchableOpacity style={styles.backRow} onPress={() => go('Creators', '/creators')}>
          <Icon name="arrow-back" size={20} color={TEXT} />
          <Text style={styles.backText}>Creators</Text>
        </TouchableOpacity>
        <View style={styles.creatorProfileHeader}>
          <Avatar name={c.display_name || c.username} uri={c.avatar_url} size={88} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
            <Text style={styles.creatorProfileName}>
              {c.display_name || c.username}
            </Text>
            <VerifiedBadge plan={plan} size={20} />
          </View>
          <Text style={styles.creatorProfileHandle}>@{c.username}</Text>
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statNum}>{totalVideos}</Text>
              <Text style={styles.statLabel}>Videos</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statNum}>{totalSubs}</Text>
              <Text style={styles.statLabel}>Subscribers</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statNum}>{totalViews}</Text>
              <Text style={styles.statLabel}>Views</Text>
            </View>
          </View>
          <View style={styles.profileActionRow}>
            <TouchableOpacity
              style={[styles.profileActionBtn, isSubbed && { backgroundColor: CARD }]}
              onPress={toggleSubscribe}
            >
              <Text style={styles.profileActionBtnText}>
                {isSubbed ? 'Subscribed' : 'Subscribe'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.profileActionBtn} onPress={openMessage}>
              <Text style={styles.profileActionBtnText}>Message</Text>
            </TouchableOpacity>
          </View>
          {c.bio ? (
            <Text style={styles.creatorProfileBio}>{c.bio}</Text>
          ) : null}
        </View>

        <View style={styles.profileTabs}>
          {[
            { key: 'videos', label: 'Videos' },
            { key: 'products', label: 'Products' },
            { key: 'collections', label: 'Collections' },
          ].map((t) => (
            <TouchableOpacity
              key={t.key}
              style={styles.profileTabButton}
              onPress={() => setProfileTab(t.key)}
            >
              <Text
                style={[
                  styles.profileTabText,
                  profileTab === t.key && { color: ORANGE },
                ]}
              >
                {t.label}
              </Text>
              {profileTab === t.key ? (
                <View style={styles.profileActiveLine} />
              ) : null}
            </TouchableOpacity>
          ))}
        </View>

        {profileTab === 'videos' &&
          (theirVideos.length === 0 ? (
            <Text style={styles.emptyText}>No videos yet.</Text>
          ) : (
            <View>
              {theirVideos.map((p) => (
                <VideoRow key={p.id} product={p} onPlay={playVideoFull} onCreator={openCreator} />
              ))}
            </View>
          ))}
        {profileTab === 'products' &&
          (theirProducts.length === 0 ? (
            <Text style={styles.emptyText}>No products yet.</Text>
          ) : (
            renderProductGrid(theirProducts)
          ))}
        {profileTab === 'collections' &&
          (theirCollections.length === 0 ? (
            <Text style={styles.emptyText}>No collections yet.</Text>
          ) : (
            renderProductGrid(theirCollections)
          ))}
      </View>
    );
  };

  /** Own creator profile — same layout as other profiles */
  const renderMyProfile = () => {
    if (!user || !isCreator(user)) {
      return (
        <View style={styles.page}>
          <Text style={styles.pageTitle}>Profile</Text>
          <Text style={styles.emptyText}>Creator account required.</Text>
          <PrimaryButton title="Become a creator" onPress={() => openAuth('creator')} />
        </View>
      );
    }
    const mineVideos = myProducts.filter((p) => p.product_type === 'video');
    const mineShop = myProducts.filter(
      (p) => p.product_type === 'photo' || p.product_type === 'bundle'
    );
    const mineCollections = myProducts.filter((p) => p.product_type === 'collection');
    const plan = membershipPlan(user);

    return (
      <View style={styles.page}>
        <View style={styles.creatorProfileHeader}>
          <Avatar
            name={user.display_name || user.username}
            uri={user.avatar_url}
            size={88}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
            <Text style={styles.creatorProfileName}>
              {user.display_name || user.username}
            </Text>
            <VerifiedBadge plan={plan} size={20} />
          </View>
          <Text style={styles.creatorProfileHandle}>@{user.username}</Text>
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statNum}>{mineVideos.length}</Text>
              <Text style={styles.statLabel}>Videos</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statNum}>{Number(user.subscriber_count || 0)}</Text>
              <Text style={styles.statLabel}>Subscribers</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statNum}>{Number(user.views_count || 0)}</Text>
              <Text style={styles.statLabel}>Views</Text>
            </View>
          </View>
          <PrimaryButton
            title="Publish / upload"
            onPress={() => go('Dashboard', '/dashboard')}
            style={{ marginTop: 14, width: '100%' }}
          />
        </View>

        <View style={styles.profileTabs}>
          {[
            { key: 'videos', label: 'Videos' },
            { key: 'products', label: 'Products' },
            { key: 'collections', label: 'Collections' },
          ].map((tab) => (
            <TouchableOpacity
              key={tab.key}
              style={styles.profileTabButton}
              onPress={() => setProfileTab(tab.key)}
            >
              <Text
                style={[
                  styles.profileTabText,
                  profileTab === tab.key && { color: ORANGE },
                ]}
              >
                {tab.label}
              </Text>
              {profileTab === tab.key ? (
                <View style={styles.profileActiveLine} />
              ) : null}
            </TouchableOpacity>
          ))}
        </View>

        {profileTab === 'videos' &&
          (mineVideos.length === 0 ? (
            <Text style={styles.emptyText}>No videos yet. Publish from dashboard.</Text>
          ) : (
            <View>
              {mineVideos.map((p) => (
                <View key={p.id} style={styles.myVideoBlock}>
                  <VideoRow
                    product={{
                      ...p,
                      creator_username: p.creator_username || user?.username,
                      creator_name: p.creator_name || user?.display_name,
                    }}
                    onPlay={playVideoFull}
                    onCreator={openCreator}
                  />
                  <TouchableOpacity
                    style={styles.deleteVideoBtn}
                    onPress={() => handleDeleteMyProduct(p)}
                  >
                    <Icon name="trash-outline" size={18} color="#ff6b6b" />
                    <Text style={styles.deleteVideoText}>Delete video</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          ))}
        {profileTab === 'products' &&
          (mineShop.length === 0 ? (
            <Text style={styles.emptyText}>No products yet.</Text>
          ) : (
            renderProductGrid(mineShop)
          ))}
        {profileTab === 'collections' &&
          (mineCollections.length === 0 ? (
            <Text style={styles.emptyText}>No collections yet.</Text>
          ) : (
            renderProductGrid(mineCollections)
          ))}
      </View>
    );
  };

  const renderAccount = () => {
    if (!user) {
      return (
        <View style={styles.page}>
          <Text style={styles.pageTitle}>Account</Text>
          <PrimaryButton title="Log in" onPress={() => openAuth('login')} />
        </View>
      );
    }
    return (
      <View style={styles.page}>
        <Text style={styles.pageTitle}>Settings</Text>
        <View style={styles.accountCard}>
          <Avatar
            name={user.display_name || user.username}
            uri={user.avatar_url}
            size={64}
          />
          <Text style={styles.accountName}>
            {user.display_name || user.username}
          </Text>
          <Text style={styles.accountHandle}>@{user.username}</Text>
          <Badge
            label={(user.role || 'customer').toUpperCase()}
            color={isCreator(user) ? ORANGE : MUTED}
          />
        </View>
        <View style={[styles.dashForm, { marginTop: 16 }]}>
          <Text style={styles.dashLabel}>Your deposit wallet</Text>
          <Text style={styles.checkoutHint}>
            Send crypto from an exchange or external wallet to your PornhubX
            address. Platform balance is used for purchases (Phase 4).
          </Text>
          {myWallet?.address || myWallet?.sol_address || myWallet?.id ? (
            <View style={styles.addressBox}>
              <Text selectable style={styles.addressText}>
                {myWallet.address ||
                  myWallet.sol_address ||
                  myWallet.wallet_address ||
                  JSON.stringify(myWallet)}
              </Text>
            </View>
          ) : (
            <Text style={styles.emptyText}>
              Wallet loads after login. Re-login if empty (Worker creates it
              automatically).
            </Text>
          )}
        </View>
        {isCreator(user) && (
          <PrimaryButton
            title="Creator profile"
            onPress={() => go('MyProfile', '/me')}
            style={{ marginTop: 14 }}
          />
        )}
        <PrimaryButton
          title="Log out"
          onPress={handleLogout}
          style={{ marginTop: 16, backgroundColor: '#3F1D1D' }}
        />
      </View>
    );
  };

  const renderDashboard = () => {
    if (!user) {
      return (
        <View style={styles.page}>
          <Text style={styles.pageTitle}>Dashboard</Text>
          <PrimaryButton title="Log in" onPress={() => openAuth('login')} />
        </View>
      );
    }
    if (!isCreator(user)) {
      return (
        <View style={styles.page}>
          <Text style={styles.pageTitle}>Creator dashboard</Text>
          <Text style={styles.emptyText}>
            You are logged in as a customer. Create a creator account to upload.
          </Text>
          <PrimaryButton
            title="Become a creator"
            onPress={() => openAuth('creator')}
            style={{ marginTop: 16 }}
          />
        </View>
      );
    }

    return (
      <View style={styles.page}>
        <Text style={styles.pageTitle}>Creator dashboard</Text>
        <Text style={styles.pageSubtitle}>
          @{user.username}
          {hasPro(user) ? ' · PRO' : ''}
          {hasPlus(user) && !hasPro(user) ? ' · PLUS' : ''}
          {!hasPlus(user) ? ' · No membership — upgrade to publish' : ''}
        </Text>

        <View style={styles.dashForm}>
          <Text style={styles.dashLabel}>Title</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Title"
            placeholderTextColor={MUTED}
            value={dashTitle}
            onChangeText={setDashTitle}
          />
          <Text style={styles.dashLabel}>Type</Text>
          <View style={styles.networkRow}>
            {['video', 'collection', 'bundle'].map((t) => (
              <TouchableOpacity
                key={t}
                style={[
                  styles.networkChip,
                  dashType === t && styles.networkChipActive,
                ]}
                onPress={() => setDashType(t)}
              >
                <Text
                  style={[
                    styles.networkChipText,
                    dashType === t && { color: '#000', fontWeight: '800' },
                  ]}
                >
                  {t}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.dashHint}>
            Video (PRO): free on Home, no price. Collection: paid video.
            Bundle: product photos + sizes + price.
          </Text>
          {dashType !== 'video' ? (
            <>
              <Text style={styles.dashLabel}>Price (USD)</Text>
              <TextInput
                style={styles.searchInput}
                value={dashPrice}
                onChangeText={setDashPrice}
                keyboardType="decimal-pad"
                placeholderTextColor={MUTED}
              />
            </>
          ) : null}
          {dashType === 'bundle' ? (
            <>
              <Text style={styles.dashLabel}>Sizes</Text>
              <View style={styles.networkRow}>
                {['XS', 'S', 'M', 'L', 'XL', '2XL'].map((s) => (
                  <TouchableOpacity
                    key={s}
                    style={[
                      styles.networkChip,
                      dashSizes.includes(s) && styles.networkChipActive,
                    ]}
                    onPress={() => toggleSize(s)}
                  >
                    <Text
                      style={[
                        styles.networkChipText,
                        dashSizes.includes(s) && {
                          color: '#000',
                          fontWeight: '800',
                        },
                      ]}
                    >
                      {s}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
          <Text style={styles.dashLabel}>Description</Text>
          <TextInput
            style={[styles.searchInput, { height: 80, textAlignVertical: 'top' }]}
            value={dashDesc}
            onChangeText={setDashDesc}
            multiline
            placeholderTextColor={MUTED}
          />
          <Text style={styles.dashLabel}>
            {dashType === 'video' || dashType === 'collection'
              ? 'Video file'
              : 'Product photo'}
          </Text>
          <OutlineButton
            title={
              dashMediaUri
                ? dashType === 'bundle'
                  ? 'Photo selected — change'
                  : 'Video selected — change'
                : dashType === 'bundle'
                ? 'Select photo'
                : 'Select video'
            }
            onPress={pickDashboardMedia}
            style={{ marginBottom: 12 }}
          />
          {dashMsg ? (
            <Text
              style={{
                color: dashMsg.toLowerCase().includes('created')
                  ? SUCCESS
                  : DANGER,
                marginBottom: 10,
              }}
            >
              {dashMsg}
            </Text>
          ) : null}
          {uploadPct != null ? (
            <View style={styles.uploadBarWrap}>
              <View style={[styles.uploadBarFill, { width: `${uploadPct}%` }]} />
              <Text style={styles.uploadBarText}>Uploading {uploadPct}%</Text>
            </View>
          ) : null}
          <PrimaryButton
            title={
              dashSaving
                ? uploadPct != null
                  ? `Uploading ${uploadPct}%…`
                  : 'Publishing…'
                : 'Publish listing'
            }
            onPress={handleCreateListing}
            loading={dashSaving}
            disabled={dashSaving}
          />
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 24 }]}>My listings</Text>
        {myProducts.length === 0 ? (
          <Text style={styles.emptyText}>None yet.</Text>
        ) : (
          renderProductGrid(myProducts)
        )}
      </View>
    );
  };

  const renderMembership = () => (
    <View style={styles.page}>
      <Text style={styles.pageTitle}>Membership</Text>
      <Text style={styles.pageSubtitle}>
        Pay with your PornhubX wallet balance (deposit crypto to your addresses first).
        PLUS: list products. PRO: publish videos to Home + profile (includes PLUS).
      </Text>
      <View style={styles.verifyGrid}>
        <View style={styles.verifyCard}>
          <Text style={[styles.verifyPlan, { color: ORANGE }]}>PLUS</Text>
          <Text style={styles.verifyPrice}>$15 / year</Text>
          <Text style={styles.verifyDesc}>
            List photos, collections and product bundles on your profile and the
            Products page.
          </Text>
          <PrimaryButton
            title="Get PLUS — $15 from wallet"
            onPress={() => buyMembershipPlan('plus')}
            style={{ marginTop: 14 }}
          />
        </View>
        <View style={[styles.verifyCard, { borderColor: BLUE }]}>
          <Text style={[styles.verifyPlan, { color: BLUE }]}>PRO</Text>
          <Text style={styles.verifyPrice}>$25 / year</Text>
          <Text style={styles.verifyDesc}>
            Everything in PLUS, plus publish videos to your profile and the Home
            feed.
          </Text>
          <PrimaryButton
            title="Get PRO — $25 from wallet"
            onPress={() => buyMembershipPlan('pro')}
            style={{ marginTop: 14, backgroundColor: BLUE }}
          />
        </View>
      </View>
    </View>
  );

  const renderVerification = () => (
    <View style={styles.page}>
      <Text style={styles.pageTitle}>Verification</Text>
      <Text style={styles.pageSubtitle}>
        PLUS (orange) and BRO/PRO-style verification require completed payment
        and eligibility — never granted by a button alone.
      </Text>
      <View style={styles.verifyGrid}>
        <View style={styles.verifyCard}>
          <Text style={[styles.verifyPlan, { color: ORANGE }]}>PLUS</Text>
          <Text style={styles.verifyDesc}>Orange badge after verified payment.</Text>
        </View>
        <View style={[styles.verifyCard, { borderColor: BLUE }]}>
          <Text style={[styles.verifyPlan, { color: BLUE }]}>BRO</Text>
          <Text style={styles.verifyDesc}>Blue badge after verified payment.</Text>
        </View>
      </View>
    </View>
  );

  const renderCategories = () => (
    <View style={styles.page}>
      <Text style={styles.pageTitle}>Categories</Text>
      {categories.length === 0 ? (
        <Text style={styles.emptyText}>No categories yet.</Text>
      ) : (
        <View style={styles.categoryList}>
          {categories.map((c) => (
            <View key={c.id} style={styles.categoryRow}>
              <Text style={styles.categoryRowName}>{c.name}</Text>
              {c.description ? (
                <Text style={styles.categoryRowDesc}>{c.description}</Text>
              ) : null}
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const renderCreators = () => (
    <View style={styles.page}>
      <Text style={styles.pageTitle}>Creators</Text>
      {creators.length === 0 ? (
        <Text style={styles.emptyText}>No creators yet.</Text>
      ) : (
        <View style={styles.creatorGrid}>
          {creators.map((c) => (
            <CreatorCard key={c.id} creator={c} onPress={openCreator} />
          ))}
        </View>
      )}
    </View>
  );

  const PLATFORM_ADDRESSES = {
    SOL: 'FrJz8aMQtC3NhVXghz7tsbbauTiM2ocWLb7PiwwCHhLn',
    ETH: '0x28f9BD71bA97ca92588d7233F4425314c80E8975',
    BTC: 'bc1qjthlw4vx7tgu6fqujcqss2d9q8ww3fk065e7e4',
    USDC: 'DLczbio67kAGDpAeYungr7vcvZaTiJb272DkT9fg5geV',
    USDT: 'DLczbio67kAGDpAeYungr7vcvZaTiJb272DkT9fg5geV',
  };

  const renderCheckout = () => {
    if (!checkoutOpen || !checkoutProduct) return null;
    const bal = Number(myWallet?.balance_usd ?? myWallet?.balance ?? 0);
    const deposit = myWallet?.deposit_addresses || myWallet || {};
    const chains = ['SOL', 'ETH', 'BTC', 'USDC', 'USDT'];
    return (
      <Modal visible animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.checkoutSheet}>
            <View style={styles.checkoutHeader}>
              <Text style={styles.checkoutTitle}>Pay with wallet</Text>
              <TouchableOpacity
                onPress={() => {
                  setCheckoutOpen(false);
                  setCheckoutStatus('idle');
                }}
              >
                <Icon name="close" size={24} color={TEXT} />
              </TouchableOpacity>
            </View>
            <Text style={styles.checkoutProductTitle}>{checkoutProduct.title}</Text>
            <Text style={styles.checkoutAmount}>
              {formatPrice(checkoutProduct.price, checkoutProduct.currency)}
            </Text>
            <Text style={styles.checkoutHint}>
              Your balance: {formatPrice(bal)}
            </Text>
            {checkoutSplit ? (
              <Text style={styles.checkoutHint}>
                Split: creator {formatPrice(checkoutSplit.creator_amount)} (80%) ·
                platform {formatPrice(checkoutSplit.platform_fee)} (20%)
              </Text>
            ) : null}
            {checkoutOrderId ? (
              <Text style={styles.checkoutHint}>Order: {checkoutOrderId}</Text>
            ) : null}

            {Array.isArray(checkoutProduct.sizes) &&
            checkoutProduct.sizes.length > 0 ? (
              <>
                <Text style={styles.checkoutLabel}>Size</Text>
                <View style={styles.networkRow}>
                  {checkoutProduct.sizes.map((s) => (
                    <TouchableOpacity
                      key={s}
                      style={[
                        styles.networkChip,
                        checkoutSize === s && styles.networkChipActive,
                      ]}
                      onPress={() => setCheckoutSize(s)}
                    >
                      <Text
                        style={[
                          styles.networkChipText,
                          checkoutSize === s && {
                            color: '#000',
                            fontWeight: '800',
                          },
                        ]}
                      >
                        {s}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            ) : null}
            <Text style={styles.checkoutLabel}>Deposit addresses (fund your wallet)</Text>
            {chains.map((c) =>
              deposit[c] ? (
                <View key={c} style={{ marginBottom: 8 }}>
                  <Text style={styles.checkoutLabel}>{c}</Text>
                  <View style={styles.addressBox}>
                    <Text selectable style={styles.addressText}>
                      {deposit[c]}
                    </Text>
                  </View>
                </View>
              ) : null
            )}
            <Text style={styles.checkoutHint}>
              Send crypto from any exchange/wallet to your addresses above. After
              balance is credited, pay here. No external checkout per product.
            </Text>
            <Text style={styles.checkoutStatus}>
              Status:{' '}
              <Text style={{ color: ORANGE, fontWeight: '700' }}>
                {checkoutStatus}
              </Text>
            </Text>
            <PrimaryButton
              title={
                checkoutStatus === 'paid'
                  ? 'Paid'
                  : checkoutStatus === 'paying'
                  ? 'Paying…'
                  : 'Pay from PornhubX balance'
              }
              onPress={payWithWalletBalance}
              disabled={checkoutStatus === 'paid' || checkoutStatus === 'paying'}
              style={{ marginTop: 16 }}
            />
          </View>
        </View>
      </Modal>
    );
  };

  const renderVideoWatch = () => {
    const p = selectedProduct;
    const url = fullscreenVideo || mediaUrl(p);
    if (!p || !url) {
      return (
        <View style={styles.page}>
          <TouchableOpacity style={styles.backRow} onPress={() => go('Home', '/')}>
            <Icon name="arrow-back" size={20} color={TEXT} />
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.emptyText}>Video not available.</Text>
        </View>
      );
    }

    const views = p.views_count ?? p.view_count ?? 0;
    const creatorName = p.creator_name || p.creator_username || 'Creator';
    const isSubbed = !!subscribedIds[p.creator_id || p.creator_username];

    const shareWatch = async () => {
      const link = `${SHARE_ORIGIN}/watch/${p.id}`;
      try {
        if (typeof navigator !== 'undefined' && navigator.share) {
          await navigator.share({ title: p.title || 'PornhubX', url: link });
        } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(link);
          Alert.alert('Link copied', link);
        }
      } catch (_) {}
    };

    return (
      <View style={styles.watchPage}>
        <View style={styles.watchTopBar}>
          <TouchableOpacity
            style={styles.fsBackBtn}
            onPress={() => {
              setFullscreenVideo(null);
              go('Home', '/');
            }}
          >
            <Icon name="arrow-back" size={22} color="#fff" />
            <Text style={styles.fsBackText}>Back</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.watchPlayer}>
          {Platform.OS === 'web' ? (
            <div style={{ width: '100%', height: '100%', background: '#000' }}>
              <video
                key={url}
                src={url}
                controls
                autoPlay
                playsInline
                style={{ width: '100%', height: '100%', backgroundColor: '#000' }}
              />
            </div>
          ) : (
            <View style={styles.fsNativeFallback}>
              <Text style={{ color: '#fff' }}>Video</Text>
            </View>
          )}
        </View>

        <ScrollView
          style={styles.watchMetaScroll}
          contentContainerStyle={{ paddingBottom: 40 }}
        >
          <Text style={styles.watchTitle}>{p.title || 'Untitled'}</Text>
          <Text style={styles.watchViews}>
            {views} views
            {p.created_at
              ? ` · ${new Date(p.created_at).toLocaleDateString()}`
              : ''}
          </Text>

          <View style={styles.watchActions}>
            <TouchableOpacity style={styles.watchActionBtn} onPress={shareWatch}>
              <Icon name="share-outline" size={22} color={TEXT} />
              <Text style={styles.watchActionLabel}>Share</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.watchActionBtn}
              onPress={() => Alert.alert('Saved', 'Favorites coming soon')}
            >
              <Icon name="heart-outline" size={22} color={TEXT} />
              <Text style={styles.watchActionLabel}>Save</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.watchActionBtn}
              onPress={() => {
                try {
                  const el = document.querySelector('.watch-video-el') || document.querySelector('video');
                  if (el?.requestFullscreen) el.requestFullscreen();
                  else if (el?.webkitEnterFullscreen) el.webkitEnterFullscreen();
                } catch (_) {}
              }}
            >
              <Icon name="expand-outline" size={22} color={TEXT} />
              <Text style={styles.watchActionLabel}>Full screen</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.watchCreatorBlock}>
            <TouchableOpacity
              style={styles.videoCreatorIdentity}
              onPress={() =>
                openCreator({
                  id: p.creator_id,
                  username: p.creator_username,
                  display_name: p.creator_name,
                })
              }
            >
              <Avatar name={creatorName} size={44} uri={p.creator_avatar_url} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.videoCreatorName}>{creatorName}</Text>
                <Text style={styles.videoCreatorMeta}>
                  {p.creator_username ? `@${p.creator_username}` : 'Creator'}
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.watchSubBtn,
                isSubbed && {
                  backgroundColor: CARD,
                  borderWidth: 1,
                  borderColor: BORDER,
                },
              ]}
              onPress={() => {
                if (!user) {
                  openAuth('login');
                  return;
                }
                const key = p.creator_id || p.creator_username;
                setSubscribedIds((prev) => ({ ...prev, [key]: !prev[key] }));
              }}
            >
              <Text style={[styles.watchSubBtnText, isSubbed && { color: TEXT }]}>
                {isSubbed ? 'Subscribed' : 'Subscribe'}
              </Text>
            </TouchableOpacity>
          </View>

          {p.description ? (
            <Text style={styles.watchDesc}>{p.description}</Text>
          ) : null}
        </ScrollView>
      </View>
    );
  };


  const copyText = async (label, value) => {
    if (!value) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(String(value));
        Alert.alert('Copied', `${label} copied`);
      } else {
        Alert.alert(label, String(value));
      }
    } catch (_) {
      Alert.alert(label, String(value));
    }
  };

  const renderWallet = () => {
    if (!user) {
      return (
        <View style={styles.page}>
          <Text style={styles.pageTitle}>Wallet</Text>
          <PrimaryButton title="Log in" onPress={() => openAuth('login')} />
        </View>
      );
    }
    const bal = Number(myWallet?.balance_usd ?? myWallet?.balance ?? 0);
    const deposit = myWallet?.deposit_addresses || {};
    const chains = ['SOL', 'ETH', 'BTC', 'USDC', 'USDT'];
    return (
      <View style={styles.page}>
        <Text style={styles.pageTitle}>Wallet</Text>
        <Text style={styles.pageSubtitle}>
          Deposit from any exchange to your addresses. Spend balance on products,
          bundles, PLUS and PRO. Sales credit 80% to creators, 20% to platform.
        </Text>

        <View style={styles.accountCard}>
          <Text style={styles.dashLabel}>Available balance</Text>
          <Text style={[styles.accountName, { marginTop: 4 }]}>
            {formatPrice(bal)}
          </Text>
          <OutlineButton
            title="Refresh balance"
            onPress={refreshWallet}
            style={{ marginTop: 14, width: '100%' }}
          />
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 22 }]}>
          Deposit addresses
        </Text>
        <Text style={styles.dashHint}>
          Tap Copy, then send crypto from your external wallet. Balance updates
          after deposit is confirmed on the network (monitoring can be enabled
          next).
        </Text>
        {chains.map((c) => {
          const a =
            deposit[c] ||
            myWallet?.[c] ||
            (c === 'SOL'
              ? myWallet?.sol_address || myWallet?.address || myWallet?.wallet_address
              : null);
          if (!a) return null;
          return (
            <View key={c} style={styles.walletAddrCard}>
              <Text style={styles.dashLabel}>{c}</Text>
              <Text selectable style={styles.addressText}>
                {a}
              </Text>
              <PrimaryButton
                title={`Copy ${c}`}
                onPress={() => copyText(c, a)}
                style={{ marginTop: 10, height: 40 }}
              />
            </View>
          );
        })}

        <View style={[styles.accountCard, { marginTop: 20, alignItems: 'flex-start' }]}>
          <Text style={styles.sectionTitle}>Security note</Text>
          <Text style={[styles.emptyText, { marginTop: 8 }]}>
            PornhubX uses custodial deposit addresses for in-app balance. A
            recoverable seed phrase for on-chain key control is not exposed in
            the app (that would risk theft if stored in the database). For
            self-custody withdrawals, connect a real custody provider in a later
            phase.
          </Text>
        </View>

        <PrimaryButton
          title="Membership (PLUS / PRO)"
          onPress={() => go('Membership', '/membership')}
          style={{ marginTop: 20 }}
        />
      </View>
    );
  };

  const renderScreen = () => {
    switch (screen) {
      case 'Home':
        return renderHome();
      case 'Videos':
        return renderProductList((p) => p.product_type === 'video', 'Videos', true);
      case 'Products':
        return renderProductList((p) => p.product_type === 'bundle' || p.product_type === 'photo', 'Products');
      case 'Collections':
        return renderProductList(
          (p) => p.product_type === 'collection',
          'Collections'
        );
      case 'Categories':
        return renderCategories();
      case 'Creators':
        return renderCreators();
      case 'Explore':
        return renderProductList(() => true, 'Explore');
      case 'Product':
        return renderProduct();
      case 'VideoWatch':
        return renderVideoWatch();
      case 'CreatorProfile':
        return renderCreatorProfile();
      case 'MyProfile':
        return renderMyProfile();
      case 'Account':
      case 'Settings':
        return renderAccount();
      case 'Dashboard':
        return renderDashboard();
      case 'Membership':
        return renderMembership();
      case 'Wallet':
        return renderWallet();
      case 'Verification':
        return renderVerification();
      case 'Search':
        return (
          <View style={styles.page}>
            <Text style={styles.pageTitle}>Search</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Search…"
              placeholderTextColor={MUTED}
              value={searchText}
              onChangeText={setSearchText}
            />
          </View>
        );
      case 'Library':
      case 'Messages':
      case 'Notifications':
        return (
          <View style={styles.page}>
            <Text style={styles.pageTitle}>{screen}</Text>
            <Text style={styles.emptyText}>Coming soon.</Text>
          </View>
        );
      default:
        return renderHome();
    }
  };

  if (!ageChecked) {
    return (
      <View style={[styles.safe, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator color={ORANGE} size="large" />
      </View>
    );
  }
  if (!ageConfirmed) {
    return <AgeGate onConfirm={handleAgeConfirm} onExit={handleAgeExit} />;
  }
  if (authVisible) {
    return (
      <AuthScreen
        mode={authMode}
        onSuccess={handleAuthSuccess}
        onClose={() => setAuthVisible(false)}
        onSwitchMode={setAuthMode}
      />
    );
  }

  if (screen === 'VideoWatch') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" backgroundColor={BLACK} />
        {renderVideoWatch()}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="light-content" backgroundColor={BLACK} />
      {renderHeader()}
      {renderMainNav()}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={{ paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={ORANGE}
            />
          }
        >
          {renderScreen()}
        </ScrollView>
      </KeyboardAvoidingView>
      {renderMenu()}
      {renderCheckout()}
      {fullscreenVideo ? (
        <Modal
          visible
          animationType="slide"
          presentationStyle="fullScreen"
          onRequestClose={() => setFullscreenVideo(null)}
        >
          <SafeAreaView style={styles.fsVideoWrap}>
            <View style={styles.fsTopBar}>
              <TouchableOpacity
                style={styles.fsBackBtn}
                onPress={() => setFullscreenVideo(null)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Icon name="arrow-back" size={22} color="#FFFFFF" />
                <Text style={styles.fsBackText}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setFullscreenVideo(null)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Icon name="close" size={26} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <View style={styles.fsPlayerBox}>
              {Platform.OS === 'web' ? (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    backgroundColor: '#000000',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <video
                    key={String(fullscreenVideo)}
                    src={fullscreenVideo}
                    controls
                    autoPlay
                    playsInline
                    style={{
                      width: '100%',
                      maxHeight: '100%',
                      backgroundColor: '#000000',
                    }}
                  />
                </div>
              ) : (
                <View style={styles.fsNativeFallback}>
                  <Icon name="play-circle" size={64} color={ORANGE} />
                  <Text style={styles.fsNativeText}>Video player</Text>
                  <PrimaryButton
                    title="Back"
                    onPress={() => setFullscreenVideo(null)}
                    style={{ marginTop: 20, minWidth: 160 }}
                  />
                </View>
              )}
            </View>

            <TouchableOpacity
              style={styles.fsBottomClose}
              onPress={() => setFullscreenVideo(null)}
            >
              <Text style={styles.fsBottomCloseText}>Close player</Text>
            </TouchableOpacity>
          </SafeAreaView>
        </Modal>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BLACK },
  scroll: { flex: 1 },
  uploadBarWrap: {
    height: 36,
    borderRadius: 10,
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    marginBottom: 12,
    justifyContent: 'center',
  },
  uploadBarFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: ORANGE,
    opacity: 0.35,
  },
  uploadBarText: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  watchPage: { flex: 1, backgroundColor: BLACK },
  watchTopBar: {
    height: 48,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BLACK,
  },
  watchPlayer: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
  },
  watchMetaScroll: { flex: 1, backgroundColor: BLACK },
  watchTitle: {
    color: TEXT,
    fontSize: 17,
    fontWeight: '800',
    paddingHorizontal: 14,
    paddingTop: 14,
    lineHeight: 24,
  },
  watchViews: {
    color: MUTED,
    fontSize: 13,
    paddingHorizontal: 14,
    marginTop: 6,
  },
  watchActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    marginTop: 14,
  },
  watchActionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    minWidth: 72,
  },
  watchActionLabel: {
    color: TEXT,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  watchCreatorBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginTop: 18,
    gap: 12,
  },
  watchSubBtn: {
    backgroundColor: ORANGE,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  watchSubBtnText: { color: '#000', fontSize: 13, fontWeight: '800' },
  watchDesc: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 21,
    paddingHorizontal: 14,
    marginTop: 16,
  },
  sizeLine: {
    color: ORANGE,
    fontSize: 11,
    fontWeight: '700',
    marginTop: 4,
  },
  fsVideoWrap: {
    flex: 1,
    backgroundColor: '#000000',
  },
  fsTopBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    backgroundColor: '#000000',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#222',
  },
  fsBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  fsBackText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  fsPlayerBox: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'center',
  },
  fsNativeFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#000000',
  },
  fsNativeText: {
    color: MUTED,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 12,
  },
  fsBottomClose: {
    height: 54,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A0A0A',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#333',
  },
  fsBottomCloseText: {
    color: ORANGE,
    fontSize: 15,
    fontWeight: '800',
  },
  ageGate: { flex: 1, backgroundColor: BLACK, justifyContent: 'center' },
  ageGateInner: { paddingHorizontal: 28, alignItems: 'center' },
  logoMarkLarge: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: '#1A1008',
    borderWidth: 2,
    borderColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  logoLetterLarge: { color: ORANGE, fontSize: 28, fontWeight: '900' },
  ageTitle: { color: TEXT, fontSize: 28, fontWeight: '900' },
  ageSubtitle: { color: MUTED, fontSize: 14, marginTop: 6, marginBottom: 28 },
  ageWarningBox: {
    width: '100%',
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    alignItems: 'center',
  },
  ageWarningTitle: { color: ORANGE, fontSize: 18, fontWeight: '800', marginTop: 10 },
  ageWarningText: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 10,
  },
  headerWrap: {
    backgroundColor: BLACK,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BORDER,
    paddingBottom: 8,
  },
  headerTop: {
    height: 52,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  logoMark: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#1A1008',
    borderWidth: 1.5,
    borderColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoLetter: { color: ORANGE, fontSize: 13, fontWeight: '900' },
  logoText: { color: TEXT, fontSize: 16, fontWeight: '900' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headerIconBtn: { padding: 6 },
  headerAvatarBtn: { padding: 2 },
  headerTextBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  headerTextBtnLabel: { color: TEXT, fontSize: 13, fontWeight: '700' },
  headerPrimaryBtn: {
    backgroundColor: ORANGE,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  headerPrimaryBtnLabel: { color: '#000', fontSize: 13, fontWeight: '800' },
  headerSearchRow: { paddingHorizontal: 12, paddingTop: 2 },
  headerSearch: {
    height: 40,
    borderRadius: 20,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  headerSearchInput: { flex: 1, color: TEXT, fontSize: 14, paddingVertical: 0 },
  mainNav: {
    maxHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BORDER,
    backgroundColor: BLACK,
  },
  mainNavContent: { paddingHorizontal: 8, alignItems: 'center', gap: 4 },
  navItem: { paddingHorizontal: 12, paddingVertical: 10 },
  navItemActive: { borderBottomWidth: 2, borderBottomColor: ORANGE },
  navItemText: { color: MUTED, fontSize: 13, fontWeight: '600' },
  navItemTextActive: { color: ORANGE, fontWeight: '800' },
  page: { padding: 16 },
  pageTitle: { color: TEXT, fontSize: 24, fontWeight: '900', marginBottom: 6 },
  pageSubtitle: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
  },
  emptyText: { color: MUTED, fontSize: 14, lineHeight: 20, marginTop: 12 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 16 },
  backText: { color: TEXT, fontSize: 15, fontWeight: '700' },
  primaryBtn: {
    height: 46,
    borderRadius: 23,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryBtnText: { color: '#000', fontSize: 15, fontWeight: '800' },
  outlineBtn: {
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  outlineBtnText: { color: TEXT, fontSize: 15, fontWeight: '700' },
  hero: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    marginBottom: 24,
  },
  heroTitle: { color: TEXT, fontSize: 26, fontWeight: '900' },
  heroSubtitle: { color: MUTED, fontSize: 14, lineHeight: 21, marginTop: 8 },
  section: { marginBottom: 28 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { color: TEXT, fontSize: 18, fontWeight: '800' },
  sectionLink: { color: ORANGE, fontSize: 13, fontWeight: '700' },
  productGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  videoRow: {
    marginBottom: 18,
  },
  videoRowThumb: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#1a1a1a',
    position: 'relative',
  },
  videoRowImage: {
    width: '100%',
    height: '100%',
    backgroundColor: '#1a1a1a',
  },
  videoRowPlay: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoRowTitle: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
    lineHeight: 20,
  },
  videoRowMeta: {
    color: MUTED,
    fontSize: 12,
    marginTop: 4,
  },
  productCard: {
    width: (SCREEN_W - 44) / 2,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
    minHeight: 220,
  },
  productThumbWrap: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: SURFACE,
    position: 'relative',
  },
  productThumb: { width: '100%', height: '100%' },
  productThumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  playBadge: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  priceBadge: {
    position: 'absolute',
    left: 8,
    top: 8,
    backgroundColor: ORANGE,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  priceBadgeText: { color: '#000', fontSize: 11, fontWeight: '800' },
  productMeta: { padding: 10 },
  productTitle: { color: TEXT, fontSize: 13, fontWeight: '700' },
  productCreator: { color: MUTED, fontSize: 11, marginTop: 4 },
  productDetailMedia: {
    width: '100%',
    aspectRatio: 16 / 10,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: SURFACE,
    marginBottom: 16,
  },
  productDetailImage: { width: '100%', height: '100%' },
  productDetailTitle: { color: TEXT, fontSize: 22, fontWeight: '900' },
  productDetailCreator: {
    color: ORANGE,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 6,
  },
  productDetailMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
  },
  productDetailPrice: { color: TEXT, fontSize: 20, fontWeight: '900' },
  productDetailDesc: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 14,
  },
  checkoutHint: {
    color: '#6B7280',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 12,
  },
  categoryList: { gap: 8 },
  categoryRow: {
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
  },
  categoryRowName: { color: TEXT, fontSize: 15, fontWeight: '700' },
  categoryRowDesc: { color: MUTED, fontSize: 12, marginTop: 4 },
  creatorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  creatorCard: {
    width: (SCREEN_W - 56) / 3,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    alignItems: 'center',
  },
  creatorName: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 8,
    textAlign: 'center',
  },
  creatorHandle: { color: MUTED, fontSize: 11, marginTop: 2 },
  creatorBadges: { flexDirection: 'row', gap: 4, marginTop: 6 },
  creatorProfileHeader: { alignItems: 'center', paddingVertical: 12 },
  creatorProfileName: {
    color: TEXT,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 12,
  },
  creatorProfileHandle: { color: MUTED, fontSize: 14, marginTop: 4 },
  creatorProfileBio: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 12,
    paddingHorizontal: 20,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    marginTop: 16,
    paddingVertical: 8,
  },
  statItem: { alignItems: 'center', minWidth: 72 },
  statNum: { color: TEXT, fontSize: 16, fontWeight: '900' },
  statLabel: { color: MUTED, fontSize: 11, marginTop: 2 },
  profileActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    width: '100%',
  },
  profileActionBtn: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileActionBtnText: { color: TEXT, fontSize: 13, fontWeight: '800' },
  profileTabs: {
    height: 44,
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BORDER,
    marginBottom: 14,
    marginTop: 8,
  },
  profileTabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  profileTabText: { color: MUTED, fontSize: 13, fontWeight: '700' },
  profileActiveLine: {
    position: 'absolute',
    bottom: 0,
    width: 48,
    height: 3,
    borderRadius: 2,
    backgroundColor: ORANGE,
  },
  accountCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    alignItems: 'center',
  },
  accountName: {
    color: TEXT,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 12,
  },
  accountHandle: {
    color: ORANGE,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  dashForm: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
  },
  dashLabel: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 4,
  },
  dashHint: { color: '#6B7280', fontSize: 11, marginBottom: 8, lineHeight: 16 },
  verifyGrid: { gap: 14 },
  verifyCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: BORDER,
    padding: 20,
  },
  verifyPlan: { fontSize: 22, fontWeight: '900', letterSpacing: 1 },
  verifyPrice: {
    color: TEXT,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 6,
  },
  verifyDesc: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 10,
  },
  searchInput: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE,
    paddingHorizontal: 14,
    color: TEXT,
    fontSize: 15,
    marginBottom: 12,
  },
  networkRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  networkChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CARD,
  },
  networkChipActive: { backgroundColor: ORANGE, borderColor: ORANGE },
  networkChipText: { color: TEXT, fontSize: 12, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'flex-end',
  },
  checkoutSheet: {
    backgroundColor: SURFACE,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 36,
    borderTopWidth: 1,
    borderColor: BORDER,
  },
  checkoutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  checkoutTitle: { color: TEXT, fontSize: 18, fontWeight: '800' },
  checkoutProductTitle: { color: MUTED, fontSize: 14 },
  checkoutAmount: {
    color: TEXT,
    fontSize: 28,
    fontWeight: '900',
    marginTop: 4,
    marginBottom: 16,
  },
  checkoutLabel: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
    marginTop: 8,
  },
  addressBox: {
    backgroundColor: CARD,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  addressText: {
    color: TEXT,
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  checkoutStatus: { color: MUTED, fontSize: 13, marginTop: 14 },
  // Menu
  menuBackdrop: { flex: 1, flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.55)' },
  menuDismiss: { flex: 1 },
  menuSheet: {
    width: Math.min(SCREEN_W * 0.86, 360),
    backgroundColor: '#0E0E0E',
    borderLeftWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  menuBrand: { color: TEXT, fontSize: 18, fontWeight: '900' },
  menuProfile: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  menuName: { color: TEXT, fontSize: 16, fontWeight: '800' },
  menuSeeProfile: { color: MUTED, fontSize: 12, marginTop: 2 },
  menuPromo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: BLUE,
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  menuPromoText: { color: TEXT, fontSize: 12, flex: 1, fontWeight: '600' },
  menuIconsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  menuIconItem: { alignItems: 'center', width: '30%' },
  menuIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  menuIconLabel: { color: MUTED, fontSize: 11, fontWeight: '600' },
  menuGrid: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  menuTile: {
    flex: 1,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
    alignItems: 'center',
    gap: 8,
  },
  menuTileText: { color: TEXT, fontSize: 12, fontWeight: '700' },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
    marginBottom: 10,
  },
  menuRowText: { color: TEXT, fontSize: 15, fontWeight: '700' },
  menuLogout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
  },
  menuLogoutText: { color: MUTED, fontSize: 14, fontWeight: '700' },
});
