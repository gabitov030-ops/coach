
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  StatusBar,
} from 'react-native'

import { SafeAreaView } from 'react-native-safe-area-context'

// ============================================
// ЦВЕТОВАЯ ПАЛИТРА COACH
// ============================================

const COLORS = {
  background: '#0B0A10',
  card: '#15131D',
  cardLight: '#1C1927',
  purple: '#A78BFA',
  purpleDark: '#7C3AED',
  text: '#F5F3FA',
  secondary: '#9691A5',
  border: '#292433',
  muted: '#514B60',
}

// ============================================
// ДАТА
// ============================================

function getTodayDate() {
  const date = new Date()

  const formatted = date.toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return formatted.charAt(0).toUpperCase() + formatted.slice(1)
}

// ============================================
// КАРТОЧКА РАЗДЕЛА
// ============================================

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: string
  title: string
  description: string
}) {
  return (
    <View style={styles.featureCard}>
      <View style={styles.featureIcon}>
        <Text style={styles.featureIconText}>{icon}</Text>
      </View>

      <Text style={styles.featureTitle}>{title}</Text>
      <Text style={styles.featureDescription}>
        {description}
      </Text>
    </View>
  )
}

// ============================================
// ГЛАВНЫЙ ЭКРАН COACH
// ============================================

export default function HomeScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >

        {/* ШАПКА ПРИЛОЖЕНИЯ */}

        <View style={styles.header}>
          <View style={styles.brand}>
            <View style={styles.logo}>
              <Text style={styles.logoText}>C</Text>
            </View>

            <View>
              <Text style={styles.brandName}>COACH</Text>
              <Text style={styles.brandSubtitle}>
                PERSONAL FITNESS
              </Text>
            </View>
          </View>

          <View style={styles.dateBadge}>
            <Text style={styles.dateText}>
              {getTodayDate()}
            </Text>
          </View>
        </View>

        {/* ГЛАВНЫЙ БАННЕР */}

        <View style={styles.heroCard}>
          <View style={styles.heroGlow} />

          <Text style={styles.heroLabel}>
            COACH • ТВОЙ ПРОГРЕСС
          </Text>

          <Text style={styles.heroTitle}>
            Стань сильнее{'\n'}
            <Text style={styles.heroAccent}>
              каждый день.
            </Text>
          </Text>

          <Text style={styles.heroDescription}>
            Тренируйся осознанно, следи за питанием
            и постепенно приближайся к своей цели.
          </Text>

          <View style={styles.heroFooter}>
            <View style={styles.heroDot} />
            <Text style={styles.heroFooterText}>
              Твой путь начинается здесь
            </Text>
          </View>
        </View>

        {/* СВОДКА ДНЯ */}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Твой день
          </Text>
          <Text style={styles.sectionSubtitle}>
            Сегодня
          </Text>
        </View>

        <View style={styles.statsGrid}>

          <View style={styles.statCard}>
            <View style={styles.statTop}>
              <Text style={styles.statIcon}>◷</Text>
              <Text style={styles.statLabel}>
                Тренировки
              </Text>
            </View>

            <Text style={styles.statValue}>—</Text>

            <Text style={styles.statHint}>
              Подключим историю
            </Text>
          </View>

          <View style={styles.statCard}>
            <View style={styles.statTop}>
              <Text style={styles.statIcon}>◉</Text>
              <Text style={styles.statLabel}>
                Калории
              </Text>
            </View>

            <Text style={styles.statValue}>—</Text>

            <Text style={styles.statHint}>
              Подключим питание
            </Text>
          </View>

        </View>

        {/* ОСНОВНЫЕ РАЗДЕЛЫ */}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            Твои инструменты
          </Text>
        </View>

        <View style={styles.featuresGrid}>

          <FeatureCard
            icon="↗"
            title="Тренировки"
            description="Программы и рабочие веса"
          />

          <FeatureCard
            icon="◉"
            title="Питание"
            description="Калории и баланс БЖУ"
          />

          <FeatureCard
            icon="▥"
            title="Статистика"
            description="Анализ твоего прогресса"
          />

          <FeatureCard
            icon="▦"
            title="Календарь"
            description="Планирование занятий"
          />

        </View>

        {/* БЛОК ПРОГРЕССА */}

        <View style={styles.progressCard}>
          <View style={styles.progressHeader}>
            <View>
              <Text style={styles.progressTitle}>
                Твой прогресс
              </Text>

              <Text style={styles.progressSubtitle}>
                Всё в одном месте
              </Text>
            </View>

            <Text style={styles.progressIcon}>✦</Text>
          </View>

          <View style={styles.progressDivider} />

          <Text style={styles.progressEmptyTitle}>
            Здесь начинается твоя история
          </Text>

          <Text style={styles.progressEmptyText}>
            После подключения аккаунта здесь появятся
            твои тренировки, питание и динамика результатов.
          </Text>
        </View>

        {/* ПОДВАЛ */}

        <View style={styles.footer}>
          <Text style={styles.footerBrand}>
            COACH
          </Text>

          <Text style={styles.footerText}>
            BUILD YOUR BEST SELF
          </Text>
        </View>

      </ScrollView>
    </SafeAreaView>
  )
}

// ============================================
// СТИЛИ
// ============================================

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 36,
  },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 28,
  },

  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },

  logo: {
    width: 43,
    height: 43,
    backgroundColor: COLORS.purpleDark,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },

  logoText: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '900',
  },

  brandName: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 2,
  },

  brandSubtitle: {
    color: COLORS.secondary,
    fontSize: 8,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginTop: 3,
  },

  dateBadge: {
    backgroundColor: COLORS.card,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  dateText: {
    color: COLORS.secondary,
    fontSize: 10,
    fontWeight: '600',
  },

  heroCard: {
    backgroundColor: '#191425',
    borderRadius: 23,
    padding: 23,
    marginBottom: 29,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#35264B',
  },

  heroGlow: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: '#6437A0',
    opacity: 0.18,
    top: -85,
    right: -65,
  },

  heroLabel: {
    color: COLORS.purple,
    fontWeight: '800',
    fontSize: 10,
    letterSpacing: 1.5,
    marginBottom: 19,
  },

  heroTitle: {
    color: COLORS.text,
    fontSize: 35,
    fontWeight: '900',
    lineHeight: 42,
    letterSpacing: -1,
  },

  heroAccent: {
    color: COLORS.purple,
  },

  heroDescription: {
    color: '#B5ADBF',
    fontSize: 13,
    lineHeight: 21,
    marginTop: 15,
    maxWidth: 280,
  },

  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 24,
    gap: 9,
  },

  heroDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: COLORS.purple,
  },

  heroFooterText: {
    color: COLORS.purple,
    fontSize: 11,
    fontWeight: '700',
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 15,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.3,
  },

  sectionSubtitle: {
    color: COLORS.secondary,
    fontSize: 11,
  },

  statsGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 30,
  },

  statCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    padding: 16,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    minHeight: 124,
  },

  statTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  statIcon: {
    color: COLORS.purple,
    fontSize: 17,
  },

  statLabel: {
    color: COLORS.secondary,
    fontSize: 11,
    fontWeight: '600',
  },

  statValue: {
    color: COLORS.text,
    fontSize: 29,
    fontWeight: '900',
    marginTop: 10,
  },

  statHint: {
    color: COLORS.muted,
    fontSize: 9,
    marginTop: 3,
  },

  featuresGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 28,
  },

  featureCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: COLORS.card,
    borderRadius: 17,
    padding: 15,
    borderWidth: 1,
    borderColor: COLORS.border,
    minHeight: 120,
  },

  featureIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#292039',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },

  featureIconText: {
    color: COLORS.purple,
    fontSize: 19,
    fontWeight: '800',
  },

  featureTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },

  featureDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 5,
    lineHeight: 15,
  },

  progressCard: {
    backgroundColor: COLORS.card,
    borderRadius: 19,
    padding: 19,
    borderWidth: 1,
    borderColor: COLORS.border,
  },

  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  progressTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },

  progressSubtitle: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 5,
  },

  progressIcon: {
    color: COLORS.purple,
    fontSize: 25,
  },

  progressDivider: {
    height: 1,
    backgroundColor: COLORS.border,
    marginVertical: 17,
  },

  progressEmptyTitle: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '700',
  },

  progressEmptyText: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 8,
  },

  footer: {
    alignItems: 'center',
    marginTop: 30,
    gap: 5,
  },

  footerBrand: {
    color: COLORS.purple,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 3,
  },

  footerText: {
    color: COLORS.muted,
    fontSize: 8,
    letterSpacing: 1.5,
  },
})
