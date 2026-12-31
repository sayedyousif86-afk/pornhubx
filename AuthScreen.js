
import React, { useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { supabase } from './supabase';

const REDIRECT_URL = 'https://pornhubx.live';

export default function AuthScreen() {
  const [isLogin, setIsLogin] = useState(true);
  const [isForgot, setIsForgot] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('');

  const showMessage = (text, type = 'error') => {
    setMessage(text);
    setMessageType(type);
  };

  const handleAuth = async () => {
    const cleanEmail = email.trim().toLowerCase();

    setMessage('');
    setMessageType('');

    if (!cleanEmail || !cleanEmail.includes('@')) {
      showMessage('Please enter a valid email address.');
      return;
    }

    if (!isForgot && password.length < 6) {
      showMessage('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);

    try {
      if (isForgot) {
        const { error } =
          await supabase.auth.resetPasswordForEmail(cleanEmail, {
            redirectTo: REDIRECT_URL,
          });

        if (error) {
          showMessage('Reset failed: ' + error.message);
        } else {
          showMessage(
            'Reset email requested. Check your inbox and spam folder.',
            'success'
          );
        }
      } else if (isLogin) {
        const { data, error } =
          await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });

        if (error) {
          showMessage('Login failed: ' + error.message);
        } else if (data.session) {
          showMessage('Login successful. Loading PornhubX...', 'success');
        } else {
          showMessage('Login returned no active session.');
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });

        if (error) {
          showMessage('Sign up failed: ' + error.message);
        } else if (data.session) {
          showMessage('Account created successfully.', 'success');
        } else {
          showMessage(
            'Account created. Please confirm your email.',
            'success'
          );
        }
      }
    } catch (error) {
      showMessage('Unexpected error: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.logoContainer}>
          <View style={styles.brandRow}>
            <Text style={styles.brandWhite}>PORN</Text>
            <View style={styles.brandBadge}>
              <Text style={styles.brandBadgeText}>HUB</Text>
            </View>
            <Text style={styles.brandWhite}>X</Text>
          </View>

          <Text style={styles.tagline}>
            YOUR WORLD. YOUR CONTENT.
          </Text>

          <View style={styles.dividerLine} />

          <Text style={styles.ageNotice}>
            ADULTS 18+ ONLY
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>
            {isForgot
              ? 'Reset password'
              : isLogin
              ? 'Welcome back'
              : 'Join PornhubX'}
          </Text>

          <Text style={styles.subtitle}>
            {isForgot
              ? 'Enter your email address to receive a reset link.'
              : isLogin
              ? 'Sign in to access your account.'
              : 'Create your account and start building your creator profile.'}
          </Text>

          <Text style={styles.label}>EMAIL ADDRESS</Text>

          <TextInput
            style={styles.input}
            placeholder="Enter your email"
            placeholderTextColor="#777777"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
          />

          {!isForgot && (
            <>
              <Text style={styles.label}>PASSWORD</Text>

              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  placeholder="Enter your password"
                  placeholderTextColor="#777777"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType={
                    isLogin ? 'password' : 'newPassword'
                  }
                />

                <TouchableOpacity
                  style={styles.eyeButton}
                  onPress={() => setShowPassword(!showPassword)}
                  activeOpacity={0.7}
                  accessibilityLabel={
                    showPassword ? 'Hide password' : 'Show password'
                  }
                >
                  <Ionicons
                    name={
                      showPassword
                        ? 'eye-off-outline'
                        : 'eye-outline'
                    }
                    size={21}
                    color="#AAAAAA"
                  />
                </TouchableOpacity>
              </View>
            </>
          )}

          {message !== '' && (
            <View
              style={[
                styles.messageBox,
                messageType === 'success'
                  ? styles.successBox
                  : styles.errorBox,
              ]}
            >
              <Text
                style={[
                  styles.messageText,
                  messageType === 'success'
                    ? styles.successText
                    : styles.errorText,
                ]}
              >
                {message}
              </Text>
            </View>
          )}

          <TouchableOpacity
            style={[
              styles.primaryButton,
              loading && styles.disabledButton,
            ]}
            onPress={handleAuth}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#000000" />
            ) : (
              <Text style={styles.primaryButtonText}>
                {isForgot
                  ? 'SEND RESET LINK'
                  : isLogin
                  ? 'SIGN IN'
                  : 'CREATE ACCOUNT'}
              </Text>
            )}
          </TouchableOpacity>

          {isLogin && !isForgot && (
            <TouchableOpacity
              onPress={() => {
                setIsForgot(true);
                setMessage('');
              }}
              style={styles.linkButton}
            >
              <Text style={styles.linkText}>
                Forgot password?
              </Text>
            </TouchableOpacity>
          )}

          {isForgot ? (
            <TouchableOpacity
              onPress={() => {
                setIsForgot(false);
                setIsLogin(true);
                setMessage('');
              }}
              style={styles.switchButton}
            >
              <Text style={styles.switchText}>
                Back to{' '}
                <Text style={styles.highlight}>Sign In</Text>
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => {
                setIsLogin(!isLogin);
                setPassword('');
                setShowPassword(false);
                setMessage('');
              }}
              style={styles.switchButton}
            >
              <Text style={styles.switchText}>
                {isLogin
                  ? "Don't have an account? "
                  : 'Already have an account? '}
                <Text style={styles.highlight}>
                  {isLogin ? 'Sign Up' : 'Sign In'}
                </Text>
              </Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.footer}>
          © {new Date().getFullYear()} PORNHUBX
        </Text>

        <Text style={styles.footerSub}>
          Adults 18+ only. All rights reserved.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#080808',
  },

  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 35,
  },

  logoContainer: {
    alignItems: 'center',
    marginBottom: 32,
  },

  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  brandWhite: {
    color: '#FFFFFF',
    fontSize: 36,
    fontWeight: '900',
    letterSpacing: -1.5,
  },

  brandBadge: {
    backgroundColor: '#FF9900',
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
    marginHorizontal: 2,
  },

  brandBadgeText: {
    color: '#000000',
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: -1,
  },

  tagline: {
    color: '#AAAAAA',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    marginTop: 13,
  },

  dividerLine: {
    width: 48,
    height: 3,
    backgroundColor: '#FF9900',
    borderRadius: 5,
    marginTop: 19,
  },

  ageNotice: {
    color: '#FF9900',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: 14,
  },

  card: {
    backgroundColor: '#111111',
    borderRadius: 14,
    padding: 23,
    borderWidth: 1,
    borderColor: '#292929',
  },

  title: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '900',
    letterSpacing: -0.7,
  },

  subtitle: {
    color: '#999999',
    fontSize: 14,
    marginTop: 10,
    marginBottom: 30,
    lineHeight: 21,
  },

  label: {
    color: '#DDDDDD',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 9,
  },

  input: {
    backgroundColor: '#080808',
    borderWidth: 1,
    borderColor: '#353535',
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 16,
    color: '#FFFFFF',
    fontSize: 15,
    marginBottom: 23,
  },

  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#080808',
    borderWidth: 1,
    borderColor: '#353535',
    borderRadius: 8,
    marginBottom: 20,
  },

  passwordInput: {
    flex: 1,
    paddingHorizontal: 15,
    paddingVertical: 16,
    color: '#FFFFFF',
    fontSize: 15,
  },

  eyeButton: {
    paddingHorizontal: 15,
    paddingVertical: 13,
  },

  primaryButton: {
    backgroundColor: '#FF9900',
    paddingVertical: 17,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },

  disabledButton: {
    opacity: 0.6,
  },

  primaryButtonText: {
    color: '#000000',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1,
  },

  messageBox: {
    padding: 13,
    borderRadius: 8,
    marginBottom: 15,
    borderWidth: 1,
  },

  errorBox: {
    backgroundColor: '#251416',
    borderColor: '#71343B',
  },

  successBox: {
    backgroundColor: '#142019',
    borderColor: '#315A40',
  },

  messageText: {
    fontSize: 13,
    lineHeight: 19,
  },

  errorText: {
    color: '#FF9BA8',
  },

  successText: {
    color: '#91E2B0',
  },

  linkButton: {
    alignItems: 'center',
    paddingTop: 20,
  },

  linkText: {
    color: '#FF9900',
    fontSize: 13,
    fontWeight: '700',
  },

  switchButton: {
    alignItems: 'center',
    marginTop: 27,
  },

  switchText: {
    color: '#999999',
    fontSize: 13,
  },

  highlight: {
    color: '#FF9900',
    fontWeight: '900',
  },

  footer: {
    color: '#777777',
    textAlign: 'center',
    marginTop: 30,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },

  footerSub: {
    color: '#555555',
    textAlign: 'center',
    marginTop: 7,
    fontSize: 10,
  },
});
