/**
 * PornhubX — Adult Digital Content Marketplace
 * Domain: pornhubx.live
 * Design: Black + Orange (professional adult marketplace)
 * Backend: Cloudflare Workers + D1 + R2 via ./api.js
 *
 * Rules enforced by this app:
 * - First visit shows 18+ age confirmation (NOT forced login)
 * - Public browsing without account
 * - Auth only for purchase, messaging, following, favorites, creator dashboard
 * - No Phantom / wallet-connect for customers
 * - No internal customer wallets
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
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
import { VideoView, useVideoPlayer } from 'expo-video';
import AuthScreen from './AuthScreen';
import { api } from './api';

const SCREEN_W = Dimensions.get('window').width;
const SCREEN_H = Dimensions.get('window').height;

// ─── Brand ───────────────────────────────────────────────────────────────────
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
const BLUE = '#1D9BF0'; // secondary accent for BRO / verification page

const SHARE_ORIGIN = 'https://pornhubx.live';

// ─── Theme ───────────────────────────────────────────────────────────────────
const C = {
  bg: BLACK,
  surface: SURFACE,
  card: CARD,
  text: TEXT,
  muted: MUTED,
  border: BORDER,
  accent: ORANGE,
  accentDim: ORANGE_DIM,
  blue: BLUE,
  success: SUCCESS,
  danger: DANGER,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────
function timeAgo(date) {
  if (!date) return '';
  const seconds = Math.floor((Date.now() - new Date(date).getTime()) / 1000);
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  return new Date(date).toLocaleDateString();
}

function formatPrice(amount, currency = 'USD') {
  const n = Number(amount) || 0;
  if (currency === 'USD') return `$${n.toFixed(2)}`;
  return `${n.toFixed(4)} ${currency}`;
}

function countLabel(value) {
  if (!value) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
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

// ─── Age gate storage ────────────────────────────────────────────────────────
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

// ─── Small UI primitives ─────────────────────────────────────────────────────
function Icon({ name, size = 22, color }) {
  return <Ionicons name={name} size={size} color={color || C.text} />;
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
        borderColor: color === ORANGE ? 'rgba(255,107,0,0.35)' : 'rgba(29,155,240,0.35)',
      }}
    >
      <Text style={{ color, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 }}>
        {label}
      </Text>
    </View>
  );
}

function PrimaryButton({ title, onPress, disabled, style, loading }) {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.primaryBtn,
        (disabled || loading) && { opacity: 0.5 },
        style,
      ]}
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

// ─── Age Confirmation Screen ─────────────────────────────────────────────────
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
            This website contains adult content intended only for adults aged 18
            or older (or the higher minimum age required by applicable law).
            {'\n\n'}
            By entering you confirm that you are of legal age and that you agree
            to view adult material.
          </Text>
        </View>

        <PrimaryButton
          title="I am 18 or older — Enter"
          onPress={onConfirm}
          style={{ width: '100%', marginTop: 28 }}
        />
        <OutlineButton
          title="Exit"
          onPress={onExit}
          style={{ width: '100%', marginTop: 12 }}
        />
        <Text style={styles.ageLegal}>
          Age confirmation is not a substitute for legally required age
          assurance. PornhubX prohibits illegal, non-consensual, or underage
          content.
        </Text>
      </View>
    </SafeAreaView>
  );
}

// ─── Product Card ────────────────────────────────────────────────────────────
function ProductCard({ product, onPress }) {
  const thumb =
    product.thumbnail_url ||
    product.preview_url ||
    (product.thumbnail_key
      ? `${SHARE_ORIGIN}/media/${product.thumbnail_key}`
      : null);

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
              name={
                product.product_type === 'video'
                  ? 'videocam'
                  : product.product_type === 'photo' ||
                    product.product_type === 'collection'
                  ? 'images'
                  : 'cube'
              }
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
        <View style={styles.priceBadge}>
          <Text style={styles.priceBadgeText}>
            {formatPrice(product.price, product.currency)}
          </Text>
        </View>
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
      </View>
    </TouchableOpacity>
  );
}

// ─── Creator Card ────────────────────────────────────────────────────────────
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
        {creator.bro_verified ? <Badge label="BRO" color={BLUE} /> : null}
      </View>
    </TouchableOpacity>
  );
}

// ─── Category Chip ───────────────────────────────────────────────────────────
function CategoryChip({ item, selected, onPress }) {
  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onPress?.(item)}
      style={[
        styles.categoryChip,
        selected && { backgroundColor: ORANGE, borderColor: ORANGE },
      ]}
    >
      <Text
        style={[
          styles.categoryChipText,
          selected && { color: '#000', fontWeight: '800' },
        ]}
      >
        {item.name || item}
      </Text>
    </TouchableOpacity>
  );
}

// ─── Main App ────────────────────────────────────────────────────────────────
export default function App() {
  // ── Age gate ─────────────────────────────────────────────────────────────
  const [ageConfirmed, setAgeConfirmedState] = useState(false);
  const [ageChecked, setAgeChecked] = useState(false);

  // ── Auth ─────────────────────────────────────────────────────────────────
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [authVisible, setAuthVisible] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // login | register | creator

  // ── Navigation ───────────────────────────────────────────────────────────
  const [screen, setScreen] = useState('Home');
  // Home | Videos | Photos | Categories | Collections | Creators | Explore
  // Premium | Membership | Verification | Product | CreatorProfile
  // Dashboard | Library | Messages | Notifications | Settings | Admin | Search

  // ── Data ─────────────────────────────────────────────────────────────────
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [creators, setCreators] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedCreator, setSelectedCreator] = useState(null);

  // ── Checkout ─────────────────────────────────────────────────────────────
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutProduct, setCheckoutProduct] = useState(null);
  const [checkoutNetwork, setCheckoutNetwork] = useState('SOL');
  const [checkoutStatus, setCheckoutStatus] = useState('idle');
  // idle | awaiting | detected | confirming | success | failed | expired

  const scrollRef = useRef(null);

  // ── Boot: age + session restore ──────────────────────────────────────────
  useEffect(() => {
    setAgeConfirmedState(getAgeConfirmed());
    setAgeChecked(true);

    // Restore login after refresh (token in localStorage via api.js)
    (async () => {
      try {
        if (!api.me) return;
        const data = await api.me();
        if (data?.user) {
          setUser(data.user);
          setSession({ token: true, user_id: data.user.id });
        }
      } catch (_) {
        // no token or expired — stay logged out
      }
    })();
  }, []);

  // ── Public data load (Phase 2: products + categories + creators) ─────────
  const loadPublicData = useCallback(async () => {
    setLoading(true);
    try {
      const [prodRes, catRes, creatorRes] = await Promise.allSettled([
        api.getProducts?.(40) ?? Promise.resolve({ products: [] }),
        api.getCategories?.() ?? Promise.resolve({ categories: [] }),
        api.getCreators?.(40) ?? Promise.resolve({ creators: [] }),
      ]);

      if (prodRes.status === 'fulfilled') {
        const list = prodRes.value?.products || prodRes.value || [];
        setProducts(Array.isArray(list) ? list : []);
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

  const onRefresh = () => {
    setRefreshing(true);
    loadPublicData();
  };

  // ── Age handlers ─────────────────────────────────────────────────────────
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

  // ── Auth helpers ─────────────────────────────────────────────────────────
  const openAuth = (mode = 'login') => {
    setAuthMode(mode);
    setAuthVisible(true);
  };

  const handleAuthSuccess = (sessionData, userData) => {
    setSession(sessionData);
    setUser(userData);
    setAuthVisible(false);
  };

  const handleLogout = async () => {
    try {
      if (api.logout) await api.logout();
    } catch (_) {}
    setSession(null);
    setUser(null);
    setScreen('Home');
  };

  // ── Navigation ───────────────────────────────────────────────────────────
  const go = (next, path) => {
    setScreen(next);
    if (path) setWebPath(path);
    try {
      scrollRef.current?.scrollTo?.({ y: 0, animated: false });
    } catch (_) {}
  };

  const openProduct = async (product) => {
    setSelectedProduct(product);
    go('Product', `/product/${product.id}`);
    // Phase 2: refresh detail from API when available
    try {
      if (product?.id && api.getProduct) {
        const data = await api.getProduct(product.id);
        if (data?.product) setSelectedProduct(data.product);
      }
    } catch (_) {}
  };

  const openCreator = async (creator) => {
    setSelectedCreator(creator);
    go(
      'CreatorProfile',
      `/creator/${creator.username || creator.id}`
    );
    try {
      if (creator?.username && api.getCreator) {
        const data = await api.getCreator(creator.username);
        if (data?.creator) setSelectedCreator(data.creator);
      }
    } catch (_) {}
  };

  const startPurchase = (product) => {
    if (!session || !user) {
      openAuth('login');
      return;
    }
    setCheckoutProduct(product);
    setCheckoutStatus('awaiting');
    setCheckoutOpen(true);
  };

  // ── Header (2 rows on mobile — no overlap) ───────────────────────────────
  const renderHeader = () => (
    <View style={styles.headerWrap}>
      {/* Row 1: Logo + auth */}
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
          {user?.role === 'creator' || user?.role === 'admin' ? (
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => go('Dashboard', '/dashboard')}
            >
              <Icon name="cloud-upload-outline" size={22} color={ORANGE} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => openAuth('creator')}
            >
              <Icon name="cloud-upload-outline" size={22} color={ORANGE} />
            </TouchableOpacity>
          )}

          {user ? (
            <TouchableOpacity
              style={styles.headerAvatarBtn}
              onPress={() => go('Settings', '/settings')}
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

      {/* Row 2: Search full width */}
      <View style={styles.headerSearchRow}>
        <View style={styles.headerSearch}>
          <Icon name="search" size={16} color={MUTED} />
          <TextInput
            style={styles.headerSearchInput}
            placeholder="Search creators, videos, photos…"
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

  // ── Main nav ─────────────────────────────────────────────────────────────
  const NAV_ITEMS = [
    { key: 'Home', label: 'Home', path: '/' },
    { key: 'Videos', label: 'Videos', path: '/videos' },
    { key: 'Photos', label: 'Photos', path: '/photos' },
    { key: 'Categories', label: 'Categories', path: '/categories' },
    { key: 'Collections', label: 'Collections', path: '/collections' },
    { key: 'Creators', label: 'Creators', path: '/creators' },
    { key: 'Explore', label: 'Explore', path: '/explore' },
    { key: 'Premium', label: 'Premium', path: '/premium' },
    { key: 'Membership', label: 'Membership', path: '/membership' },
    { key: 'Verification', label: 'Verification', path: '/verification' },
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

  // ── Homepage ─────────────────────────────────────────────────────────────
  const renderHome = () => {
    const videos = products.filter((p) => p.product_type === 'video');
    const photos = products.filter(
      (p) => p.product_type === 'photo' || p.product_type === 'collection'
    );
    const premium = products.filter(
      (p) => p.visibility === 'premium' || p.product_type === 'bundle'
    );

    return (
      <View style={styles.page}>
        {/* Hero */}
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>Discover Creators</Text>
          <Text style={styles.heroSubtitle}>
            Photos, videos, collections & exclusive content. Pay with crypto.
            Creators keep 80%.
          </Text>
          <View style={styles.heroActions}>
            <PrimaryButton
              title="Explore Content"
              onPress={() => go('Explore', '/explore')}
              style={{ flex: 1 }}
            />
            <OutlineButton
              title="Become a Creator"
              onPress={() => openAuth('creator')}
              style={{ flex: 1 }}
            />
          </View>
        </View>

        {/* Categories */}
        {categories.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Categories</Text>
              <TouchableOpacity onPress={() => go('Categories', '/categories')}>
                <Text style={styles.sectionLink}>See all</Text>
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {categories.slice(0, 12).map((cat) => (
                <CategoryChip
                  key={cat.id || cat.slug || cat.name}
                  item={cat}
                  selected={selectedCategory?.id === cat.id}
                  onPress={(c) => {
                    setSelectedCategory(c);
                    go('Categories', `/categories`);
                  }}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* Latest uploads */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Latest Uploads</Text>
            <TouchableOpacity onPress={() => go('Explore', '/explore')}>
              <Text style={styles.sectionLink}>See all</Text>
            </TouchableOpacity>
          </View>
          {loading && products.length === 0 ? (
            <ActivityIndicator color={ORANGE} style={{ marginVertical: 24 }} />
          ) : products.length === 0 ? (
            <Text style={styles.emptyText}>
              No public products yet. Creators can upload from the dashboard.
            </Text>
          ) : (
            <View style={styles.productGrid}>
              {products.slice(0, 8).map((p) => (
                <ProductCard key={p.id} product={p} onPress={openProduct} />
              ))}
            </View>
          )}
        </View>

        {/* Videos */}
        {videos.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Videos</Text>
              <TouchableOpacity onPress={() => go('Videos', '/videos')}>
                <Text style={styles.sectionLink}>See all</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.productGrid}>
              {videos.slice(0, 4).map((p) => (
                <ProductCard key={p.id} product={p} onPress={openProduct} />
              ))}
            </View>
          </View>
        )}

        {/* Photos & collections */}
        {photos.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Photos & Collections</Text>
              <TouchableOpacity onPress={() => go('Photos', '/photos')}>
                <Text style={styles.sectionLink}>See all</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.productGrid}>
              {photos.slice(0, 4).map((p) => (
                <ProductCard key={p.id} product={p} onPress={openProduct} />
              ))}
            </View>
          </View>
        )}

        {/* Premium */}
        {premium.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Premium</Text>
              <TouchableOpacity onPress={() => go('Premium', '/premium')}>
                <Text style={styles.sectionLink}>See all</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.productGrid}>
              {premium.slice(0, 4).map((p) => (
                <ProductCard key={p.id} product={p} onPress={openProduct} />
              ))}
            </View>
          </View>
        )}

        {/* CTA for creators */}
        <View style={styles.ctaBox}>
          <Text style={styles.ctaTitle}>Sell your content</Text>
          <Text style={styles.ctaText}>
            Register as a creator, upload photos & videos, set your price.
            PornhubX takes 20%. You receive 80% automatically in crypto.
          </Text>
          <PrimaryButton
            title="Start selling"
            onPress={() => openAuth('creator')}
            style={{ marginTop: 16 }}
          />
        </View>
      </View>
    );
  };

  // ── Filtered lists ───────────────────────────────────────────────────────
  const renderProductList = (filterFn, title) => {
    const list = products.filter(filterFn);
    return (
      <View style={styles.page}>
        <Text style={styles.pageTitle}>{title}</Text>
        {loading && list.length === 0 ? (
          <ActivityIndicator color={ORANGE} style={{ marginTop: 40 }} />
        ) : list.length === 0 ? (
          <Text style={styles.emptyText}>No items found.</Text>
        ) : (
          <View style={styles.productGrid}>
            {list.map((p) => (
              <ProductCard key={p.id} product={p} onPress={openProduct} />
            ))}
          </View>
        )}
      </View>
    );
  };

  // ── Product detail ───────────────────────────────────────────────────────
  const renderProduct = () => {
    const p = selectedProduct;
    if (!p) {
      return (
        <View style={styles.page}>
          <Text style={styles.emptyText}>Product not found.</Text>
          <OutlineButton title="Back" onPress={() => go('Home', '/')} />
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
          {thumb ? (
            <Image source={{ uri: thumb }} style={styles.productDetailImage} />
          ) : (
            <View style={[styles.productDetailImage, styles.productThumbPlaceholder]}>
              <Icon name="image-outline" size={48} color={MUTED} />
            </View>
          )}
        </View>

        <Text style={styles.productDetailTitle}>{p.title}</Text>
        <TouchableOpacity
          onPress={() =>
            openCreator({
              id: p.creator_id,
              username: p.creator_username,
              display_name: p.creator_name,
            })
          }
        >
          <Text style={styles.productDetailCreator}>
            by @{p.creator_username || p.creator_name || 'creator'}
          </Text>
        </TouchableOpacity>

        <View style={styles.productDetailMeta}>
          <Badge
            label={(p.product_type || 'content').toUpperCase()}
            color={ORANGE}
          />
          <Text style={styles.productDetailPrice}>
            {formatPrice(p.price, p.currency)}
          </Text>
        </View>

        {p.description ? (
          <Text style={styles.productDetailDesc}>{p.description}</Text>
        ) : null}

        <PrimaryButton
          title={`Buy — ${formatPrice(p.price, p.currency)}`}
          onPress={() => startPurchase(p)}
          style={{ marginTop: 20 }}
        />
        <Text style={styles.checkoutHint}>
          Pay with SOL, USDT, USDC, ETH or BTC. No wallet connection required.
          You keep access after payment is verified on-chain.
        </Text>
      </View>
    );
  };

  // ── Creator profile (public) ─────────────────────────────────────────────
  const renderCreatorProfile = () => {
    const c = selectedCreator;
    if (!c) {
      return (
        <View style={styles.page}>
          <Text style={styles.emptyText}>Creator not found.</Text>
        </View>
      );
    }
    const creatorProducts = products.filter(
      (p) => p.creator_id === c.id || p.creator_username === c.username
    );

    return (
      <View style={styles.page}>
        <TouchableOpacity
          style={styles.backRow}
          onPress={() => go('Creators', '/creators')}
        >
          <Icon name="arrow-back" size={20} color={TEXT} />
          <Text style={styles.backText}>Back</Text>
        </TouchableOpacity>

        <View style={styles.creatorProfileHeader}>
          <Avatar
            name={c.display_name || c.username}
            uri={c.avatar_url}
            size={88}
          />
          <Text style={styles.creatorProfileName}>
            {c.display_name || c.username}
          </Text>
          <Text style={styles.creatorProfileHandle}>@{c.username}</Text>
          <View style={[styles.creatorBadges, { marginTop: 10 }]}>
            {c.plus_verified ? <Badge label="PLUS" color={ORANGE} /> : null}
            {c.bro_verified ? <Badge label="BRO" color={BLUE} /> : null}
          </View>
          {c.bio ? (
            <Text style={styles.creatorProfileBio}>{c.bio}</Text>
          ) : null}
          {session ? (
            <OutlineButton
              title="Follow"
              onPress={() =>
                Alert.alert('Follow', 'Follow will be available after auth API is connected.')
              }
              style={{ marginTop: 16, minWidth: 120 }}
            />
          ) : (
            <OutlineButton
              title="Follow"
              onPress={() => openAuth('login')}
              style={{ marginTop: 16, minWidth: 120 }}
            />
          )}
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 24 }]}>Content</Text>
        {creatorProducts.length === 0 ? (
          <Text style={styles.emptyText}>No public content yet.</Text>
        ) : (
          <View style={styles.productGrid}>
            {creatorProducts.map((p) => (
              <ProductCard key={p.id} product={p} onPress={openProduct} />
            ))}
          </View>
        )}
      </View>
    );
  };

  // ── Verification page (orange + blue) ────────────────────────────────────
  const renderVerification = () => (
    <View style={styles.page}>
      <Text style={styles.pageTitle}>Verification</Text>
      <Text style={styles.pageSubtitle}>
        Stand out with PLUS or BRO verification. Badges appear on your profile
        after payment and eligibility checks are complete.
      </Text>

      <View style={styles.verifyGrid}>
        <View style={[styles.verifyCard, { borderColor: 'rgba(255,107,0,0.5)' }]}>
          <Text style={[styles.verifyPlan, { color: ORANGE }]}>PLUS</Text>
          <Text style={styles.verifyPrice}>Verification plan</Text>
          <Text style={styles.verifyDesc}>
            Orange PLUS badge on your profile and next to your username.
            Eligibility and identity checks required before the badge is granted.
          </Text>
          <PrimaryButton
            title="Get PLUS"
            onPress={() => {
              if (!session) openAuth('login');
              else
                Alert.alert(
                  'PLUS',
                  'PLUS verification checkout will use the live payment API.'
                );
            }}
            style={{ marginTop: 16 }}
          />
        </View>

        <View style={[styles.verifyCard, { borderColor: 'rgba(29,155,240,0.5)' }]}>
          <Text style={[styles.verifyPlan, { color: BLUE }]}>BRO</Text>
          <Text style={styles.verifyPrice}>Verification plan</Text>
          <Text style={styles.verifyDesc}>
            Blue BRO badge on your profile and next to your username.
            Eligibility and identity checks required before the badge is granted.
          </Text>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: BLUE, marginTop: 16 }]}
            onPress={() => {
              if (!session) openAuth('login');
              else
                Alert.alert(
                  'BRO',
                  'BRO verification checkout will use the live payment API.'
                );
            }}
          >
            <Text style={[styles.primaryBtnText, { color: '#fff' }]}>Get BRO</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text style={[styles.ageLegal, { marginTop: 20 }]}>
        Verification is never granted by simply clicking a button. Payment,
        eligibility, and required checks must complete first. The backend
        controls verification status.
      </Text>
    </View>
  );

  // ── Membership ───────────────────────────────────────────────────────────
  const renderMembership = () => (
    <View style={styles.page}>
      <Text style={styles.pageTitle}>Membership</Text>
      <Text style={styles.pageSubtitle}>
        Optional platform memberships. Separate from PLUS / BRO verification.
      </Text>

      <View style={styles.verifyGrid}>
        <View style={styles.verifyCard}>
          <Text style={[styles.verifyPlan, { color: ORANGE }]}>Plus</Text>
          <Text style={styles.verifyPrice}>$15 / year</Text>
          <Text style={styles.verifyDesc}>
            Membership badge and enhanced account features. Does not automatically
            grant PLUS verification.
          </Text>
          <PrimaryButton
            title="Subscribe — $15/yr"
            onPress={() => {
              if (!session) openAuth('login');
              else
                Alert.alert(
                  'Membership',
                  'Membership checkout will use the live crypto payment flow.'
                );
            }}
            style={{ marginTop: 16 }}
          />
        </View>

        <View style={styles.verifyCard}>
          <Text style={[styles.verifyPlan, { color: BLUE }]}>Pro</Text>
          <Text style={styles.verifyPrice}>$25 / year</Text>
          <Text style={styles.verifyDesc}>
            Pro membership badge and additional discovery features. Does not
            automatically grant BRO verification.
          </Text>
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: BLUE, marginTop: 16 }]}
            onPress={() => {
              if (!session) openAuth('login');
              else
                Alert.alert(
                  'Membership',
                  'Membership checkout will use the live crypto payment flow.'
                );
            }}
          >
            <Text style={[styles.primaryBtnText, { color: '#fff' }]}>
              Subscribe — $25/yr
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );

  // ── Creator dashboard (scaffold) ─────────────────────────────────────────
  // ── Categories page ──────────────────────────────────────────────────────
  const renderCategories = () => (
    <View style={styles.page}>
      <Text style={styles.pageTitle}>Categories</Text>
      {categories.length === 0 ? (
        <Text style={styles.emptyText}>
          Categories will appear from the D1 database once seeded.
        </Text>
      ) : (
        <View style={styles.categoryList}>
          {categories.map((cat) => (
            <TouchableOpacity
              key={cat.id || cat.slug}
              style={styles.categoryRow}
              onPress={() => {
                setSelectedCategory(cat);
              }}
            >
              <Text style={styles.categoryRowName}>{cat.name}</Text>
              {cat.description ? (
                <Text numberOfLines={1} style={styles.categoryRowDesc}>
                  {cat.description}
                </Text>
              ) : null}
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );

  // ── Creators page ────────────────────────────────────────────────────────
  const renderCreators = () => (
    <View style={styles.page}>
      <Text style={styles.pageTitle}>Creators</Text>
      <Text style={styles.pageSubtitle}>
        Public creator profiles. Follow requires an account.
      </Text>
      {creators.length === 0 ? (
        <Text style={styles.emptyText}>
          Creator directory will load from the users / creator_profiles tables.
        </Text>
      ) : (
        <View style={styles.creatorGrid}>
          {creators.map((c) => (
            <CreatorCard key={c.id} creator={c} onPress={openCreator} />
          ))}
        </View>
      )}
    </View>
  );


  // ── Account page (avatar top-right) ──────────────────────────────────────
  const renderAccount = () => {
    if (!user) {
      return (
        <View style={styles.page}>
          <Text style={styles.pageTitle}>Account</Text>
          <Text style={styles.emptyText}>You are browsing as a guest.</Text>
          <PrimaryButton
            title="Log in"
            onPress={() => openAuth('login')}
            style={{ marginTop: 12 }}
          />
          <OutlineButton
            title="Create account"
            onPress={() => openAuth('register')}
            style={{ marginTop: 10 }}
          />
        </View>
      );
    }

    return (
      <View style={styles.page}>
        <Text style={styles.pageTitle}>Account</Text>
        <View style={styles.accountCard}>
          <Avatar
            name={user.display_name || user.username}
            uri={user.avatar_url}
            size={72}
          />
          <Text style={styles.accountName}>
            {user.display_name || user.username}
          </Text>
          <Text style={styles.accountHandle}>@{user.username}</Text>
          <Text style={styles.accountMeta}>{user.email}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            {user.plus_verified ? <Badge label="PLUS" color={ORANGE} /> : null}
            {user.bro_verified ? <Badge label="BRO" color={BLUE} /> : null}
            <Badge
              label={(user.role || 'customer').toUpperCase()}
              color={user.role === 'creator' ? ORANGE : MUTED}
            />
          </View>
        </View>

        {(user.role === 'creator' || user.role === 'admin') && (
          <PrimaryButton
            title="Creator dashboard"
            onPress={() => go('Dashboard', '/dashboard')}
            style={{ marginTop: 16 }}
          />
        )}

        <OutlineButton
          title="Membership"
          onPress={() => go('Membership', '/membership')}
          style={{ marginTop: 10 }}
        />
        <OutlineButton
          title="Verification"
          onPress={() => go('Verification', '/verification')}
          style={{ marginTop: 10 }}
        />

        <PrimaryButton
          title="Log out"
          onPress={handleLogout}
          style={{ marginTop: 24, backgroundColor: '#3F1D1D' }}
        />
      </View>
    );
  };

  // ── Phase 3: Creator dashboard + create product ──────────────────────────
  const [dashTitle, setDashTitle] = useState('');
  const [dashPrice, setDashPrice] = useState('9.99');
  const [dashType, setDashType] = useState('photo');
  const [dashDesc, setDashDesc] = useState('');
  const [dashSaving, setDashSaving] = useState(false);
  const [myProducts, setMyProducts] = useState([]);
  const [dashMsg, setDashMsg] = useState('');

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
    if (screen === 'Dashboard' && user && (user.role === 'creator' || user.role === 'admin')) {
      loadMyProducts();
    }
  }, [screen, user, loadMyProducts]);

  const handleCreateProduct = async () => {
    setDashMsg('');
    const title = dashTitle.trim();
    const price = Number(dashPrice);
    if (!title) {
      setDashMsg('Title is required.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setDashMsg('Enter a valid price.');
      return;
    }
    setDashSaving(true);
    try {
      if (!api.createProduct) {
        throw new Error('Upload API not available. Update api.js and Worker.');
      }
      const data = await api.createProduct({
        title,
        description: dashDesc.trim(),
        product_type: dashType,
        price,
        currency: 'USD',
        visibility: 'public',
        status: 'active',
      });
      setDashMsg('Product created. Media upload (R2) comes next — listing is live with placeholder.');
      setDashTitle('');
      setDashDesc('');
      setDashPrice('9.99');
      await loadMyProducts();
      await loadPublicData();
      if (data?.product) {
        // stay on dashboard
      }
    } catch (e) {
      setDashMsg(e?.message || 'Could not create product.');
    } finally {
      setDashSaving(false);
    }
  };

  const renderDashboard = () => {
    if (!user || (user.role !== 'creator' && user.role !== 'admin')) {
      return (
        <View style={styles.page}>
          <Text style={styles.pageTitle}>Creator dashboard</Text>
          <Text style={styles.emptyText}>
            Creator account required. Register as a creator to upload and sell.
          </Text>
          <PrimaryButton
            title="Become a Creator"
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
          @{user.username} · Create a listing. Full R2 media upload is Phase 3b.
        </Text>

        <View style={styles.dashForm}>
          <Text style={styles.dashLabel}>Title</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Product title"
            placeholderTextColor={MUTED}
            value={dashTitle}
            onChangeText={setDashTitle}
          />

          <Text style={styles.dashLabel}>Type</Text>
          <View style={styles.networkRow}>
            {['photo', 'video', 'collection', 'bundle'].map((t) => (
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

          <Text style={styles.dashLabel}>Price (USD)</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="9.99"
            placeholderTextColor={MUTED}
            value={dashPrice}
            onChangeText={setDashPrice}
            keyboardType="decimal-pad"
          />

          <Text style={styles.dashLabel}>Description</Text>
          <TextInput
            style={[styles.searchInput, { height: 90, textAlignVertical: 'top' }]}
            placeholder="Describe your content"
            placeholderTextColor={MUTED}
            value={dashDesc}
            onChangeText={setDashDesc}
            multiline
          />

          {dashMsg ? (
            <Text style={{ color: dashMsg.includes('created') ? SUCCESS : DANGER, marginBottom: 10 }}>
              {dashMsg}
            </Text>
          ) : null}

          <PrimaryButton
            title="Create product"
            onPress={handleCreateProduct}
            loading={dashSaving}
          />
        </View>

        <Text style={[styles.sectionTitle, { marginTop: 28 }]}>My products</Text>
        {myProducts.length === 0 ? (
          <Text style={styles.emptyText}>No products yet.</Text>
        ) : (
          <View style={styles.productGrid}>
            {myProducts.map((p) => (
              <ProductCard key={p.id} product={p} onPress={openProduct} />
            ))}
          </View>
        )}
      </View>
    );
  };


  // ── Checkout modal ───────────────────────────────────────────────────────
  const PLATFORM_ADDRESSES = {
    SOL: 'FrJz8aMQtC3NhVXghz7tsbbauTiM2ocWLb7PiwwCHhLn',
    ETH: '0x28f9BD71bA97ca92588d7233F4425314c80E8975',
    BTC: 'bc1qjthlw4vx7tgu6fqujcqss2d9q8ww3fk065e7e4',
    USDC: 'DLczbio67kAGDpAeYungr7vcvZaTiJb272DkT9fg5geV',
    USDT: 'DLczbio67kAGDpAeYungr7vcvZaTiJb272DkT9fg5geV',
  };

  const renderCheckout = () => {
    if (!checkoutOpen || !checkoutProduct) return null;
    const addr = PLATFORM_ADDRESSES[checkoutNetwork] || PLATFORM_ADDRESSES.SOL;
    const amount = checkoutProduct.price;

    return (
      <Modal visible animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.checkoutSheet}>
            <View style={styles.checkoutHeader}>
              <Text style={styles.checkoutTitle}>Checkout</Text>
              <TouchableOpacity
                onPress={() => {
                  setCheckoutOpen(false);
                  setCheckoutStatus('idle');
                }}
              >
                <Icon name="close" size={24} color={TEXT} />
              </TouchableOpacity>
            </View>

            <Text style={styles.checkoutProductTitle}>
              {checkoutProduct.title}
            </Text>
            <Text style={styles.checkoutAmount}>
              {formatPrice(amount, checkoutProduct.currency)}
            </Text>

            <Text style={styles.checkoutLabel}>Pay with</Text>
            <View style={styles.networkRow}>
              {['SOL', 'USDC', 'USDT', 'ETH', 'BTC'].map((n) => (
                <TouchableOpacity
                  key={n}
                  style={[
                    styles.networkChip,
                    checkoutNetwork === n && styles.networkChipActive,
                  ]}
                  onPress={() => setCheckoutNetwork(n)}
                >
                  <Text
                    style={[
                      styles.networkChipText,
                      checkoutNetwork === n && { color: '#000', fontWeight: '800' },
                    ]}
                  >
                    {n}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.checkoutLabel}>Send exact amount to</Text>
            <View style={styles.addressBox}>
              <Text selectable style={styles.addressText}>
                {addr}
              </Text>
            </View>
            <Text style={styles.checkoutHint}>
              Pay from any external wallet or exchange. Do not connect Phantom
              to PornhubX. Payment is credited only after on-chain verification.
              80% goes to the creator wallet automatically; 20% is platform
              commission.
            </Text>

            <Text style={styles.checkoutStatus}>
              Status:{' '}
              <Text style={{ color: ORANGE, fontWeight: '700' }}>
                {checkoutStatus === 'awaiting'
                  ? 'Awaiting payment'
                  : checkoutStatus}
              </Text>
            </Text>

            <PrimaryButton
              title="I have sent the payment"
              onPress={() =>
                Alert.alert(
                  'Verification',
                  'The backend will monitor the chain for the correct amount, address, network and confirmations. Do not mark payments successful from the client.'
                )
              }
              style={{ marginTop: 16 }}
            />
            <OutlineButton
              title="Cancel"
              onPress={() => {
                setCheckoutOpen(false);
                setCheckoutStatus('idle');
              }}
              style={{ marginTop: 10 }}
            />
          </View>
        </View>
      </Modal>
    );
  };

  // ── Screen router ────────────────────────────────────────────────────────
  const renderScreen = () => {
    switch (screen) {
      case 'Home':
        return renderHome();
      case 'Videos':
        return renderProductList(
          (p) => p.product_type === 'video',
          'Videos'
        );
      case 'Photos':
        return renderProductList(
          (p) =>
            p.product_type === 'photo' || p.product_type === 'collection',
          'Photos & Collections'
        );
      case 'Collections':
        return renderProductList(
          (p) => p.product_type === 'collection' || p.product_type === 'bundle',
          'Collections & Bundles'
        );
      case 'Premium':
        return renderProductList(
          (p) => p.visibility === 'premium' || p.product_type === 'bundle',
          'Premium'
        );
      case 'Categories':
        return renderCategories();
      case 'Creators':
        return renderCreators();
      case 'Explore':
        return renderProductList(() => true, 'Explore');
      case 'Product':
        return renderProduct();
      case 'CreatorProfile':
        return renderCreatorProfile();
      case 'Verification':
        return renderVerification();
      case 'Membership':
        return renderMembership();
      case 'Dashboard':
        return renderDashboard();
      case 'Search':
        return (
          <View style={styles.page}>
            <Text style={styles.pageTitle}>Search</Text>
            <TextInput
              style={styles.searchInput}
              placeholder="Creators, videos, photos, collections…"
              placeholderTextColor={MUTED}
              value={searchText}
              onChangeText={setSearchText}
              autoFocus
            />
            <Text style={styles.emptyText}>
              Results will query D1 products, creators and categories.
            </Text>
          </View>
        );
      case 'Settings':
      case 'Account':
        return renderAccount();
      default:
        return renderHome();
    }
  };

  // ── Boot gate ────────────────────────────────────────────────────────────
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

  // ── Auth overlay (does NOT block public browsing) ────────────────────────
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

  // ── Main shell ───────────────────────────────────────────────────────────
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
              colors={[ORANGE]}
            />
          }
        >
          {renderScreen()}
        </ScrollView>
      </KeyboardAvoidingView>

      {renderCheckout()}
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BLACK,
  },
  scroll: {
    flex: 1,
  },

  // Age gate
  ageGate: {
    flex: 1,
    backgroundColor: BLACK,
    justifyContent: 'center',
  },
  ageGateInner: {
    paddingHorizontal: 28,
    alignItems: 'center',
  },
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
  logoLetterLarge: {
    color: ORANGE,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 1,
  },
  ageTitle: {
    color: TEXT,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 1,
  },
  ageSubtitle: {
    color: MUTED,
    fontSize: 14,
    marginTop: 6,
    marginBottom: 28,
  },
  ageWarningBox: {
    width: '100%',
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    alignItems: 'center',
  },
  ageWarningTitle: {
    color: ORANGE,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 10,
  },
  ageWarningText: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 10,
  },
  ageLegal: {
    color: '#6B7280',
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 20,
  },

  // Header (2 rows — no overlap on mobile)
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
  logoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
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
  logoLetter: {
    color: ORANGE,
    fontSize: 13,
    fontWeight: '900',
  },
  logoText: {
    color: TEXT,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  headerIconBtn: {
    padding: 6,
  },
  headerAvatarBtn: {
    padding: 2,
  },
  headerTextBtn: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  headerTextBtnLabel: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
  },
  headerPrimaryBtn: {
    backgroundColor: ORANGE,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  headerPrimaryBtnLabel: {
    color: '#000',
    fontSize: 13,
    fontWeight: '800',
  },
  headerSearchRow: {
    paddingHorizontal: 12,
    paddingTop: 2,
  },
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
  headerSearchInput: {
    flex: 1,
    color: TEXT,
    fontSize: 14,
    paddingVertical: 0,
  },

  // Main nav
  mainNav: {
    maxHeight: 44,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BORDER,
    backgroundColor: BLACK,
  },
  mainNavContent: {
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 4,
  },
  navItem: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  navItemActive: {
    borderBottomWidth: 2,
    borderBottomColor: ORANGE,
  },
  navItemText: {
    color: MUTED,
    fontSize: 13,
    fontWeight: '600',
  },
  navItemTextActive: {
    color: ORANGE,
    fontWeight: '800',
  },

  // Page
  page: {
    padding: 16,
  },
  pageTitle: {
    color: TEXT,
    fontSize: 24,
    fontWeight: '900',
    marginBottom: 6,
  },
  pageSubtitle: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 18,
  },
  emptyText: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 12,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  backText: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '700',
  },

  // Buttons
  primaryBtn: {
    height: 46,
    borderRadius: 23,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryBtnText: {
    color: '#000',
    fontSize: 15,
    fontWeight: '800',
  },
  outlineBtn: {
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  outlineBtnText: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '700',
  },

  // Hero
  hero: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    marginBottom: 24,
  },
  heroTitle: {
    color: TEXT,
    fontSize: 26,
    fontWeight: '900',
  },
  heroSubtitle: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 8,
  },
  heroActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 18,
  },

  // Sections
  section: {
    marginBottom: 28,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '800',
  },
  sectionLink: {
    color: ORANGE,
    fontSize: 13,
    fontWeight: '700',
  },

  // Product grid
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  productCard: {
    width: (SCREEN_W - 44) / 2,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: 'hidden',
  },
  productThumbWrap: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: SURFACE,
    position: 'relative',
  },
  productThumb: {
    width: '100%',
    height: '100%',
  },
  productThumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  priceBadgeText: {
    color: '#000',
    fontSize: 11,
    fontWeight: '800',
  },
  productMeta: {
    padding: 10,
  },
  productTitle: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
  },
  productCreator: {
    color: MUTED,
    fontSize: 11,
    marginTop: 4,
  },

  // Product detail
  productDetailMedia: {
    width: '100%',
    aspectRatio: 16 / 10,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: SURFACE,
    marginBottom: 16,
  },
  productDetailImage: {
    width: '100%',
    height: '100%',
  },
  productDetailTitle: {
    color: TEXT,
    fontSize: 22,
    fontWeight: '900',
  },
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
  productDetailPrice: {
    color: TEXT,
    fontSize: 20,
    fontWeight: '900',
  },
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

  // Categories
  categoryChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE,
    marginRight: 8,
  },
  categoryChipText: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '600',
  },
  categoryList: {
    gap: 8,
  },
  categoryRow: {
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 14,
  },
  categoryRowName: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '700',
  },
  categoryRowDesc: {
    color: MUTED,
    fontSize: 12,
    marginTop: 4,
  },

  // Creators
  creatorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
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
  creatorHandle: {
    color: MUTED,
    fontSize: 11,
    marginTop: 2,
  },
  creatorBadges: {
    flexDirection: 'row',
    gap: 4,
    marginTop: 6,
  },
  creatorProfileHeader: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  creatorProfileName: {
    color: TEXT,
    fontSize: 22,
    fontWeight: '900',
    marginTop: 12,
  },
  creatorProfileHandle: {
    color: MUTED,
    fontSize: 14,
    marginTop: 4,
  },
  creatorProfileBio: {
    color: MUTED,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 12,
    paddingHorizontal: 20,
  },

  // Verification / Membership
  verifyGrid: {
    gap: 14,
  },
  verifyCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: BORDER,
    padding: 20,
  },
  verifyPlan: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: 1,
  },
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

  // Dashboard
  dashGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 8,
  },
  dashTile: {
    width: (SCREEN_W - 52) / 2,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  dashTileLabel: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
  },

  // Account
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
  accountMeta: {
    color: MUTED,
    fontSize: 13,
    marginTop: 6,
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

  // CTA
  ctaBox: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 20,
    marginTop: 8,
    marginBottom: 20,
  },
  ctaTitle: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '800',
  },
  ctaText: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },

  // Search
  searchInput: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: SURFACE,
    paddingHorizontal: 14,
    color: TEXT,
    fontSize: 15,
    marginBottom: 16,
  },

  // Checkout modal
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
  checkoutTitle: {
    color: TEXT,
    fontSize: 18,
    fontWeight: '800',
  },
  checkoutProductTitle: {
    color: MUTED,
    fontSize: 14,
  },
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
  networkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  networkChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CARD,
  },
  networkChipActive: {
    backgroundColor: ORANGE,
    borderColor: ORANGE,
  },
  networkChipText: {
    color: TEXT,
    fontSize: 12,
    fontWeight: '700',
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
  checkoutStatus: {
    color: MUTED,
    fontSize: 13,
    marginTop: 14,
  },
});
