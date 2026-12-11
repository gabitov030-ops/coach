
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'

// Цветовая палитра Coach.
const COLORS = {
  background: '#0B0A10',
  card: '#15131D',
  purple: '#A78BFA',
  text: '#F5F3FA',
  secondary: '#9691A5',
  border: '#292433',
}

export default function NutritionScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Заголовок */}
        <Text style={styles.tag}>COACH • NUTRITION</Text>

        <Text style={styles.title}>Питание</Text>

        <Text style={styles.subtitle}>
          Контролируй рацион и достигай своих целей.
        </Text>

        {/* Калории */}
        <View style={styles.caloriesCard}>
          <Text style={styles.cardLabel}>
            КАЛОРИИ ЗА СЕГОДНЯ
          </Text>

          <Text style={styles.caloriesValue}>—</Text>

          <Text style={styles.caloriesHint}>
            Данные появятся после подключения дневника питания.
          </Text>
        </View>

        {/* БЖУ */}
        <Text style={styles.sectionTitle}>
          Баланс БЖУ
        </Text>

        <View style={styles.macrosCard}>
          {[
            { name: 'Белки', unit: 'г', value: '—' },
            { name: 'Жиры', unit: 'г', value: '—' },
            { name: 'Углеводы', unit: 'г', value: '—' },
          ].map((item) => (
            <View style={styles.macroRow} key={item.name}>
              <Text style={styles.macroName}>
                {item.name}
              </Text>

              <Text style={styles.macroValue}>
                {item.value} {item.unit}
              </Text>
            </View>
          ))}
        </View>

        {/* Приёмы пищи */}
        <Text style={styles.sectionTitle}>
          Дневник питания
        </Text>

        {[
          { name: 'Завтрак', icon: '☀' },
          { name: 'Обед', icon: '◉' },
          { name: 'Ужин', icon: '☾' },
          { name: 'Перекусы', icon: '✦' },
        ].map((meal) => (
          <View style={styles.mealCard} key={meal.name}>
            <View style={styles.mealIcon}>
              <Text style={styles.mealIconText}>
                {meal.icon}
              </Text>
            </View>

            <View style={styles.mealInfo}>
              <Text style={styles.mealName}>
                {meal.name}
              </Text>

              <Text style={styles.mealDescription}>
                Пока нет записей
              </Text>
            </View>

            <Text style={styles.mealArrow}>›</Text>
          </View>
        ))}

        {/* Цели */}
        <View style={styles.goalCard}>
          <Text style={styles.goalTitle}>
            Твои цели
          </Text>

          <Text style={styles.goalDescription}>
            Здесь появятся дневные нормы калорий,
            белков, жиров и углеводов.
          </Text>
        </View>

      </ScrollView>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  content: {
    padding: 20,
    paddingBottom: 35,
  },

  tag: {
    color: COLORS.purple,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    marginTop: 12,
  },

  title: {
    color: COLORS.text,
    fontSize: 32,
    fontWeight: '900',
    marginTop: 10,
  },

  subtitle: {
    color: COLORS.secondary,
    fontSize: 13,
    marginTop: 8,
    lineHeight: 20,
  },

  caloriesCard: {
    backgroundColor: '#191425',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#35264B',
    padding: 22,
    marginTop: 27,
  },

  cardLabel: {
    color: COLORS.purple,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },

  caloriesValue: {
    color: COLORS.text,
    fontSize: 48,
    fontWeight: '900',
    marginTop: 15,
  },

  caloriesHint: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 18,
    marginTop: 6,
  },

  sectionTitle: {
    color: COLORS.text,
    fontSize: 18,
    fontWeight: '800',
    marginTop: 29,
    marginBottom: 13,
  },

  macrosCard: {
    backgroundColor: COLORS.card,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 17,
  },

  macroRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 17,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },

  macroName: {
    color: COLORS.secondary,
    fontSize: 13,
    fontWeight: '600',
  },

  macroValue: {
    color: COLORS.text,
    fontSize: 13,
    fontWeight: '800',
  },

  mealCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },

  mealIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: '#292039',
    alignItems: 'center',
    justifyContent: 'center',
  },

  mealIconText: {
    color: COLORS.purple,
    fontSize: 19,
  },

  mealInfo: {
    flex: 1,
    marginLeft: 13,
  },

  mealName: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '800',
  },

  mealDescription: {
    color: COLORS.secondary,
    fontSize: 10,
    marginTop: 5,
  },

  mealArrow: {
    color: COLORS.secondary,
    fontSize: 25,
  },

  goalCard: {
    backgroundColor: COLORS.card,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 19,
    marginTop: 19,
  },

  goalTitle: {
    color: COLORS.text,
    fontSize: 16,
    fontWeight: '800',
  },

  goalDescription: {
    color: COLORS.secondary,
    fontSize: 11,
    lineHeight: 19,
    marginTop: 9,
  },
})
