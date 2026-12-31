/**
 * PornhubX — Auth modal (Login / Register Customer / Register Creator)
 *
 * NOT an age gate. Age confirmation lives in App.js.
 * This screen is optional: public browsing works without it.
 *
 * Props:
 *   mode: 'login' | 'register' | 'creator'
 *   onSuccess(session, user)
 *   onClose()
 *   onSwitchMode(mode)
 */

import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { api } from './api';

const ORANGE = '#FF6B00';
const BLACK = '#0A0A0A';
const SURFACE = '#121212';
const CARD = '#1A1A1A';
const BORDER = '#2A2A2A';
const TEXT = '#FFFFFF';
const MUTED = '#9CA3AF';
const DANGER = '#EF4444';

export default function AuthScreen({
  mode = 'login',
  onSuccess,
  onClose,
  onSwitchMode,
}) {
  const [currentMode, setCurrentMode] = useState(mode);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const switchMode = (next) => {
    setCurrentMode(next);
    setError('');
    setInfo('');
    if (onSwitchMode) onSwitchMode(next);
  };

  const validate = () => {
    const e = email.trim().toLowerCase();
    const u = username.trim().toLowerCase();
    const p = password;

    if (!e || !e.includes('@')) {
      setError('Enter a valid email address.');
      return false;
    }

    if (currentMode !== 'login') {
      if (!u || u.length < 3 || u.length > 20) {
        setError('Username must be 3–20 characters.');
        return false;
      }
      if (!/^[a-z0-9_]+$/.test(u)) {
        setError('Username may only contain lowercase letters, numbers, and underscores.');
        return false;
      }
      if (p.length < 8) {
        setError('Password must be at least 8 characters.');
        return false;
      }
      if (p !== confirmPassword) {
        setError('Passwords do not match.');
        return false;
      }
    } else if (!p) {
      setError('Enter your password.');
      return false;
    }

    return true;
  };

  const handleSubmit = async () => {
    setError('');
    setInfo('');
    if (!validate()) return;

    setLoading(true);
    try {
      if (currentMode === 'login') {
        const result = await api.login({
          email: email.trim().toLowerCase(),
          password,
        });
        if (onSuccess) onSuccess(result.session, result.user);
      } else {
        const role = currentMode === 'creator' ? 'creator' : 'customer';
        const result = await api.register({
          email: email.trim().toLowerCase(),
          username: username.trim().toLowerCase(),
          display_name: displayName.trim() || username.trim(),
          password,
          role,
        });
        if (role === 'creator' && result.wallet) {
          setInfo(
            `Creator account created. Your payout wallet (${result.wallet.blockchain}): ${result.wallet.wallet_address}`
          );
        }
        if (onSuccess) onSuccess(result.session, result.user);
      }
    } catch (err) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const title =
    currentMode === 'login'
      ? 'Log in'
      : currentMode === 'creator'
      ? 'Become a Creator'
      : 'Create account';

  const subtitle =
    currentMode === 'login'
      ? 'Access purchases, messages, and your library.'
      : currentMode === 'creator'
      ? 'Sell photos & videos. Keep 80%. Wallet is created automatically.'
      : 'Browse free. Account required only to buy, follow, or message.';

  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={12}>
              <Text style={styles.closeText}>Close</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.subtitle}>{subtitle}</Text>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 24 }}
          >
            {currentMode !== 'login' && (
              <>
                <Text style={styles.label}>Username</Text>
                <TextInput
                  style={styles.input}
                  value={username}
                  onChangeText={setUsername}
                  placeholder="username"
                  placeholderTextColor={MUTED}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={20}
                />

                <Text style={styles.label}>Display name</Text>
                <TextInput
                  style={styles.input}
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Optional"
                  placeholderTextColor={MUTED}
                  maxLength={40}
                />
              </>
            )}

            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@email.com"
              placeholderTextColor={MUTED}
              autoCapitalize="none"
              keyboardType="email-address"
              autoCorrect={false}
            />

            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder={currentMode === 'login' ? 'Password' : 'Min 8 characters'}
              placeholderTextColor={MUTED}
              secureTextEntry
            />

            {currentMode !== 'login' && (
              <>
                <Text style={styles.label}>Confirm password</Text>
                <TextInput
                  style={styles.input}
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Confirm password"
                  placeholderTextColor={MUTED}
                  secureTextEntry
                />
              </>
            )}

            {error ? <Text style={styles.error}>{error}</Text> : null}
            {info ? <Text style={styles.info}>{info}</Text> : null}

            <TouchableOpacity
              style={[styles.primaryBtn, loading && { opacity: 0.6 }]}
              onPress={handleSubmit}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#000" />
              ) : (
                <Text style={styles.primaryBtnText}>
                  {currentMode === 'login'
                    ? 'Log in'
                    : currentMode === 'creator'
                    ? 'Create creator account'
                    : 'Create account'}
                </Text>
              )}
            </TouchableOpacity>

            <View style={styles.switchRow}>
              {currentMode === 'login' ? (
                <>
                  <TouchableOpacity onPress={() => switchMode('register')}>
                    <Text style={styles.switchLink}>Create customer account</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => switchMode('creator')}>
                    <Text style={styles.switchLink}>Become a creator</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity onPress={() => switchMode('login')}>
                  <Text style={styles.switchLink}>Already have an account? Log in</Text>
                </TouchableOpacity>
              )}
            </View>

            {currentMode === 'register' && (
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => switchMode('creator')}
              >
                <Text style={styles.secondaryBtnText}>Register as creator instead</Text>
              </TouchableOpacity>
            )}

            {currentMode === 'creator' && (
              <Text style={styles.legalNote}>
                Creators receive an individual payout wallet automatically. Private
                keys are never shown in the app. You must still meet legal
                identity, age, consent, and content rules before publishing.
              </Text>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: SURFACE,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1,
    borderColor: BORDER,
    maxHeight: '92%',
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  sheetTitle: {
    color: TEXT,
    fontSize: 20,
    fontWeight: '900',
  },
  closeText: {
    color: ORANGE,
    fontSize: 15,
    fontWeight: '700',
  },
  subtitle: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 16,
  },
  label: {
    color: MUTED,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    height: 46,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CARD,
    paddingHorizontal: 14,
    color: TEXT,
    fontSize: 15,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 24,
    backgroundColor: ORANGE,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  primaryBtnText: {
    color: '#000',
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryBtn: {
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  secondaryBtnText: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
  },
  switchRow: {
    marginTop: 18,
    gap: 12,
    alignItems: 'center',
  },
  switchLink: {
    color: ORANGE,
    fontSize: 13,
    fontWeight: '700',
  },
  error: {
    color: DANGER,
    fontSize: 13,
    marginTop: 12,
    fontWeight: '600',
  },
  info: {
    color: '#22C55E',
    fontSize: 12,
    marginTop: 12,
    lineHeight: 18,
  },
  legalNote: {
    color: '#6B7280',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 16,
    textAlign: 'center',
  },
});
