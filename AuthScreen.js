import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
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

const REDIRECT_URL =
  'https://zany-space-meme-5vpw4p4jrx5xh9vr-8081.app.github.dev';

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
          showMessage('Login successful. Loading VAYPEE...', 'success');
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
          <Image
            source={require('./public/vaypee-auth-logo.png')}
            style={styles.logoImage}
            resizeMode="contain"
          />

          <Text style={styles.logo}>VAYPEE</Text>

          <Text style={styles.tagline}>
            The World in Motion
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>
            {isForgot
              ? 'Reset password'
              : isLogin
              ? 'Welcome back'
              : 'Create your account'}
          </Text>

          <Text style={styles.subtitle}>
            {isForgot
              ? 'Enter your email address to receive a reset link.'
              : isLogin
              ? 'Sign in to continue to VAYPEE.'
              : 'Join the conversation and connect with the world.'}
          </Text>

          <Text style={styles.label}>EMAIL ADDRESS</Text>

          <TextInput
            style={styles.input}
            placeholder="Enter your email"
            placeholderTextColor="#71767B"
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
                  placeholderTextColor="#71767B"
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
                    color="#A7A7A7"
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
                  ? 'Send reset link'
                  : isLogin
                  ? 'Sign In'
                  : 'Create Account'}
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
          © VAYPEE · Connect beyond boundaries
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000000',
  },

  container: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 35,
  },

  logoContainer: {
    alignItems: 'center',
    marginBottom: 38,
  },

  logoImage: {
    width: 80,
    height: 80,
    marginBottom: 8,
  },

  logo: {
    color: '#FFFFFF',
    fontSize: 38,
    fontWeight: '900',
    letterSpacing: 5,
  },

  tagline: {
    color: '#71767B',
    fontSize: 14,
    marginTop: 9,
    letterSpacing: 0.3,
  },

  card: {
    backgroundColor: '#000000',
    borderRadius: 18,
    padding: 23,
    borderWidth: 1,
    borderColor: '#2F3336',
  },

  title: {
    color: '#FFFFFF',
    fontSize: 27,
    fontWeight: '800',
    letterSpacing: -0.7,
  },

  subtitle: {
    color: '#71767B',
    fontSize: 14,
    marginTop: 10,
    marginBottom: 30,
    lineHeight: 21,
  },

  label: {
    color: '#E7E9EA',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 9,
  },

  input: {
    backgroundColor: '#16181C',
    borderWidth: 1,
    borderColor: '#333639',
    borderRadius: 10,
    paddingHorizontal: 15,
    paddingVertical: 16,
    color: '#FFFFFF',
    fontSize: 15,
    marginBottom: 23,
  },

  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#16181C',
    borderWidth: 1,
    borderColor: '#333639',
    borderRadius: 10,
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
    backgroundColor: '#FFFFFF',
    paddingVertical: 16,
    borderRadius: 30,
    alignItems: 'center',
    marginTop: 8,
  },

  disabledButton: {
    opacity: 0.6,
  },

  primaryButtonText: {
    color: '#000000',
    fontSize: 15,
    fontWeight: '800',
  },

  messageBox: {
    padding: 13,
    borderRadius: 10,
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
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },

  switchButton: {
    alignItems: 'center',
    marginTop: 27,
  },

  switchText: {
    color: '#71767B',
    fontSize: 13,
  },

  highlight: {
    color: '#FFFFFF',
    fontWeight: '800',
  },

  footer: {
    color: '#536471',
    textAlign: 'center',
    marginTop: 32,
    fontSize: 11,
  },
});
