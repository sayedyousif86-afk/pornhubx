
import React, { useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Linking,
  BackHandler,
} from 'react-native';

const SITE_URL = 'https://pornhubx.live';

export default function AuthScreen({ navigation, onEnter, onExit }) {
  const [leaving, setLeaving] = useState(false);

  const handleEnter = () => {
    // The visitor confirms that they are an adult.
    // Continue into the public website.
    if (onEnter) {
      onEnter();
      return;
    }

    if (navigation?.replace) {
      navigation.replace('Home');
      return;
    }

    if (navigation?.navigate) {
      navigation.navigate('Home');
      return;
    }

    Linking.openURL(SITE_URL);
  };

  const handleExit = () => {
    setLeaving(true);

    if (onExit) {
      onExit();
      return;
    }

    // On web, navigate away from the adult website.
    if (typeof window !== 'undefined') {
      window.location.replace('https://www.google.com/');
      return;
    }

    // On mobile, close the current app screen where possible.
    BackHandler.exitApp();
  };

  const openPage = (path) => {
    Linking.openURL(`${SITE_URL}/${path}`);
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* BRANDING */}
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
        </View>

        {/* AGE NOTICE */}
        <View style={styles.card}>
          <Text style={styles.title}>
            Notice to Users
          </Text>

          <Text style={styles.description}>
            This website contains age-restricted materials,
            including nudity and sexually explicit content.
            By entering, you affirm that you are at least
            18 years old or the age of majority in the
            jurisdiction you are accessing this website from,
            whichever is higher, and that you consent to
            viewing this content.
          </Text>

          {/* ENTER */}
          <TouchableOpacity
            style={styles.enterButton}
            onPress={handleEnter}
            activeOpacity={0.85}
          >
            <Text style={styles.enterButtonText}>
              I am 18 or older - Enter
            </Text>
          </TouchableOpacity>

          {/* EXIT */}
          <TouchableOpacity
            style={styles.exitButton}
            onPress={handleExit}
            activeOpacity={0.85}
          >
            <Text style={styles.exitButtonText}>
              I am under 18 - Exit
            </Text>
          </TouchableOpacity>

          <Text style={styles.disclaimer}>
            Access is restricted to adults only.
          </Text>
        </View>

        {/* PARENTAL CONTROLS */}
        <View style={styles.infoSection}>
          <Text style={styles.sectionTitle}>
            Parental Controls
          </Text>

          <Text style={styles.sectionText}>
            Parents and guardians can use device settings
            and parental-control tools to block access to
            adult websites and enable SafeSearch on search
            engines.
          </Text>

          <TouchableOpacity
            onPress={() => openPage('parental-controls')}
            activeOpacity={0.7}
          >
            <Text style={styles.linkText}>
              Visit our Parental Controls page for guidance.
            </Text>
          </TouchableOpacity>
        </View>

        {/* LEGAL AND SAFETY */}
        <View style={styles.infoSection}>
          <Text style={styles.sectionTitle}>
            Legal and Safety
          </Text>

          <View style={styles.linksContainer}>
            <TouchableOpacity
              onPress={() => openPage('terms')}
            >
              <Text style={styles.footerLink}>
                Terms of Service
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => openPage('privacy-policy')}
            >
              <Text style={styles.footerLink}>
                Privacy Policy
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => openPage('content-removal')}
            >
              <Text style={styles.footerLink}>
                Content Removal
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => openPage('safety')}
            >
              <Text style={styles.footerLink}>
                Safety
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* FOOTER */}
        <View style={styles.footerContainer}>
          <View style={styles.footerDivider} />

          <Text style={styles.footerBrand}>
            PORNHUB<Text style={styles.footerAccent}>X</Text>
          </Text>

          <Text style={styles.copyright}>
            © {new Date().getFullYear()} PORNHUBX.
            {' '}All rights reserved.
          </Text>

          <Text style={styles.adultLabel}>
            ADULTS 18+ ONLY
          </Text>
        </View>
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
    paddingTop: 35,
    paddingBottom: 35,
  },

  logoContainer: {
    alignItems: 'center',
    marginBottom: 35,
  },

  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  brandWhite: {
    color: '#FFFFFF',
    fontSize: 39,
    fontWeight: '900',
    letterSpacing: -1.8,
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
    fontSize: 31,
    fontWeight: '900',
    letterSpacing: -1,
  },

  tagline: {
    color: '#999999',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: 13,
  },

  dividerLine: {
    width: 52,
    height: 3,
    backgroundColor: '#FF9900',
    borderRadius: 5,
    marginTop: 21,
  },

  card: {
    backgroundColor: '#111111',
    borderRadius: 12,
    padding: 23,
    borderWidth: 1,
    borderColor: '#292929',
  },

  title: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '900',
    marginBottom: 17,
  },

  description: {
    color: '#CCCCCC',
    fontSize: 14,
    lineHeight: 23,
    marginBottom: 27,
  },

  enterButton: {
    backgroundColor: '#FF9900',
    borderRadius: 7,
    paddingVertical: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },

  enterButtonText: {
    color: '#080808',
    fontSize: 15,
    fontWeight: '900',
  },

  exitButton: {
    backgroundColor: '#202020',
    borderWidth: 1,
    borderColor: '#454545',
    borderRadius: 7,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 12,
  },

  exitButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },

  disclaimer: {
    color: '#777777',
    textAlign: 'center',
    fontSize: 11,
    marginTop: 20,
  },

  infoSection: {
    marginTop: 30,
    paddingHorizontal: 4,
  },

  sectionTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    marginBottom: 10,
  },

  sectionText: {
    color: '#999999',
    fontSize: 13,
    lineHeight: 21,
  },

  linkText: {
    color: '#FF9900',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 12,
    lineHeight: 19,
  },

  linksContainer: {
    gap: 15,
  },

  footerLink: {
    color: '#AAAAAA',
    fontSize: 13,
    fontWeight: '600',
  },

  footerContainer: {
    alignItems: 'center',
    marginTop: 38,
  },

  footerDivider: {
    height: 1,
    backgroundColor: '#292929',
    width: '100%',
    marginBottom: 23,
  },

  footerBrand: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: -0.5,
  },

  footerAccent: {
    color: '#FF9900',
  },

  copyright: {
    color: '#777777',
    fontSize: 11,
    marginTop: 10,
    textAlign: 'center',
  },

  adultLabel: {
    color: '#FF9900',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 2,
    marginTop: 12,
  },
});
