// components/Stats.js
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Image,
  ScrollView,
  TouchableOpacity,
  Animated,
  Platform,
  Alert,
  AppState,
  DeviceEventEmitter,
} from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { width } = Dimensions.get('window');
const PADDING = width * 0.05;
const radius = 66;
const circumference = 2 * Math.PI * radius;

// Tunables
const DEFAULT_MIN_PER_TOPIC = 45;
const WEEK_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MS_IN_DAY = 1000 * 60 * 60 * 24;
const HEATMAP_DAYS = 35; // 5 weeks
const PRIMARY = '#6726d8';
const PRODUCTIVITY_WEIGHTS = { completionRatio: 0.5, streakFactor: 0.35, recency: 0.15 };

// Weekly goal (fixed)
const WEEKLY_GOAL = 12;

// small helpers
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const isoDate = (d = new Date()) => {
  const dt = new Date(d);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};
const readJSON = async (key) => {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    console.warn('Stats readJSON failed', key, e);
    return null;
  }
};

// Helper: Count completed subjects for a given day's array
const subjectsCompletedCount = (subjectsArray) => {
  if (!Array.isArray(subjectsArray)) return 0;
  return subjectsArray.reduce(
    (s, sub) => s + ((sub.topics?.[0]?.completed) ? 1 : 0),
    0
  );
};

// --- NEW CRITICAL PERSISTENCE FUNCTION ---
/**
 * Saves the current day's live subjects into the permanent studyHistory array.
 * This is crucial to ensure the streak persists across midnight.
 */
const saveHistorySnapshot = async () => {
  try {
    const todayIso = isoDate();
    const [history, todaysRecord] = await Promise.all([
      readJSON('studyHistory'),
      readJSON('todaysSubjects'),
    ]);

    const todaysSubjects = (todaysRecord && Array.isArray(todaysRecord.subjects)) ? todaysRecord.subjects : [];
    
    // Create the record to save
    const newRecord = { 
      date: todayIso, 
      subjects: todaysSubjects 
    };

    let updatedHistory = Array.isArray(history) ? [...history] : [];
    
    // Find if today's entry already exists
    const existingIndex = updatedHistory.findIndex(e => e.date === todayIso);
    
    if (existingIndex !== -1) {
      // Update existing record
      updatedHistory[existingIndex] = newRecord;
    } else {
      // Add new record (should only happen once per day)
      updatedHistory.push(newRecord);
    }

    // Sort the history chronologically before saving
    updatedHistory.sort((a, b) => a.date.localeCompare(b.date));
    
    await AsyncStorage.setItem('studyHistory', JSON.stringify(updatedHistory));
    console.log(`[Streak Fix] History snapshot saved for ${todayIso}.`);
    
  } catch (e) {
    console.error('[Streak Fix] Failed to save history snapshot:', e);
  }
};
// ----------------------------------------


/**
 * CORE STREAK LOGIC
 * Calculates the current study streak based on the rule:
 * Streak continues if (Completed Subjects >= Scheduled Subjects) for that day.
 * It reads the full history map, including the live day.
 *
 * @param {Array} history - Array of historical records { date, subjects }
 * @param {object} todaysRecord - The live record for today { subjects: [] }
 * @param {Date} referenceDate - The date to start checking from (usually 'new Date()')
 * @returns {number} The current streak length.
 */
const computeStreak = (history, todaysRecord, referenceDate = new Date()) => {
  const todayIso = isoDate(referenceDate);
  const dailyRecords = {};

  // 1. Build a map of daily completion status from history
  if (Array.isArray(history)) {
    history.forEach(entry => {
      const scheduled = Array.isArray(entry.subjects) ? entry.subjects.length : 0;
      const completed = subjectsCompletedCount(entry.subjects);
      if (scheduled > 0 || completed > 0) {
        dailyRecords[entry.date] = { scheduled, completed };
      }
    });
  }

  // 2. Override/Set today's live record
  const todaysSubjects = (todaysRecord && Array.isArray(todaysRecord.subjects)) ? todaysRecord.subjects : [];
  dailyRecords[todayIso] = {
    scheduled: todaysSubjects.length,
    completed: subjectsCompletedCount(todaysSubjects),
  };

  // 3. Iterate backwards from today to calculate the streak
  let currentStreak = 0;

  for (let i = 0; i < 100; i++) {
    const d = new Date(referenceDate);
    d.setDate(referenceDate.getDate() - i);
    const iso = isoDate(d);
    const rec = dailyRecords[iso];

    // If data is missing for a previous day (i>0), the streak is broken.
    if (!rec) {
      break; 
    }

    // Core Streak Continuation Check: Completed >= Scheduled
    const isSuccessfulDay = rec.completed >= rec.scheduled;

    if (isSuccessfulDay) {
      currentStreak++;
    } else {
      // Streak broken: Goal was missed
      break;
    }
  }

  return currentStreak;
};


// shallow compare helpers
const sameNumber = (a, b) => Number(a) === Number(b);
const sameArrayJSON = (a, b) => {
  try {
    return JSON.stringify(a || []) === JSON.stringify(b || []);
  } catch (e) {
    return false;
  }
};

// The Stats component with integrated streak calculation
const Stats = () => {
  // state
  const [todaySubjects, setTodaySubjects] = useState([]);
  const [pendingSubjects, setPendingSubjects] = useState([]);
  const [weeklyCompletedCount, setWeeklyCompletedCount] = useState(0);
  const [weeklyData, setWeeklyData] = useState([]); // last 7 days (mon..sun)
  const [heatmapData, setHeatmapData] = useState([]);
  const [totalMinutes, setTotalMinutes] = useState(0);
  const [totalCompletedTopics, setTotalCompletedTopics] = useState(0);
  const [totalScheduledWeek, setTotalScheduledWeek] = useState(0);
  const [longestStreak, setLongestStreak] = useState(0);
  const [productivityScore, setProductivityScore] = useState(0);
  const [focusScore, setFocusScore] = useState(0);
  const [sessionStreak, setSessionStreak] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  // animation
  const animatedProgress = useRef(new Animated.Value(0)).current;
  const [animatedPercent, setAnimatedPercent] = useState(0);
  const currentPercentRef = useRef(0);

  // utils
  const calcTopicMinutes = (topic) => {
    if (!topic) return DEFAULT_MIN_PER_TOPIC;
    if (typeof topic.minutes === 'number' && !isNaN(topic.minutes)) return topic.minutes;
    return DEFAULT_MIN_PER_TOPIC;
  };

  // Build heatmap + weekly data from history/today's live data
  const buildHeatmapAndWeekly = useCallback(async (referenceDate = new Date()) => {
    const todayIso = isoDate(referenceDate);
    const history = await readJSON('studyHistory');
    const todaysRecord = await readJSON('todaysSubjects');
    const pending = await readJSON('pendingSubjects');
    const todaysArray = (todaysRecord && Array.isArray(todaysRecord.subjects)) ? todaysRecord.subjects : [];
    const pendingArray = Array.isArray(pending) ? pending : [];

    const map = {};
    if (Array.isArray(history) && history.length > 0) {
      history.forEach((entry) => {
        const iso = entry.date;
        const scheduled = Array.isArray(entry.subjects) ? entry.subjects.length : 0;
        const completed = subjectsCompletedCount(entry.subjects);
        map[iso] = { scheduled, completed };
      });
    }

    // override today's live snapshot
    map[todayIso] = {
      scheduled: todaysArray.length,
      completed: subjectsCompletedCount(todaysArray),
    };

    // heatmap last HEATMAP_DAYS
    const heat = [];
    for (let i = HEATMAP_DAYS - 1; i >= 0; i--) {
      const d = new Date(referenceDate);
      d.setDate(referenceDate.getDate() - i);
      const iso = isoDate(d);
      const rec = map[iso] || { scheduled: 0, completed: 0 };
      heat.push({ date: iso, scheduled: rec.scheduled, completed: rec.completed });
    }

    // weekly: last 7 calendar days
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(referenceDate);
      d.setDate(referenceDate.getDate() - i);
      const iso = isoDate(d);
      const dayIndex = d.getDay();
      const dayLabel = WEEK_DAYS[(dayIndex + 6) % 7]; // Mon-first
      const rec = map[iso] || { scheduled: 0, completed: 0 };
      const nonStudy = rec.scheduled === 0 && rec.completed === 0; 
      week.push({ iso, dayLabel, scheduled: rec.scheduled, completed: rec.completed, nonStudy });
    }

    return { heatmap: heat, weekly: week };
  }, []);

  // Calculate streak by reading history and live today
  const calculateSessionStreak = useCallback(async () => {
    try {
      const history = await readJSON('studyHistory');
      const todaysRecord = await readJSON('todaysSubjects');
      const streak = computeStreak(history, todaysRecord, new Date());
      setSessionStreak(streak);
      await AsyncStorage.setItem('sessionStreak', String(streak));
      return streak;
    } catch (e) {
      console.error('Error calculating streak:', e);
      return 0;
    }
  }, []);

  // loadAll: read all keys and compute derived metrics.
  const loadAll = useCallback(async (opts = { force: false }) => {
    try {
      // 1. Fetch data
      const [
        todaysRaw,
        pendingRaw,
        weeklyCountRaw,
        lastCompletionRaw,
        masterRaw,
      ] = await Promise.all([
        readJSON('todaysSubjects'),
        readJSON('pendingSubjects'),
        AsyncStorage.getItem('weeklyCompletedCount'),
        AsyncStorage.getItem('lastCompletionDate'),
        readJSON('masterSubjects'),
      ]);

      const todays = (todaysRaw && Array.isArray(todaysRaw.subjects)) ? todaysRaw.subjects : [];
      const pending = Array.isArray(pendingRaw) ? pendingRaw : [];
      const weeklyCount = weeklyCountRaw ? parseInt(weeklyCountRaw, 10) : 0;
      const master = Array.isArray(masterRaw) ? masterRaw : [];

      // 2. Calculate totals and weekly data
      let minutes = 0;
      let totalCompleted = 0; 
      if (Array.isArray(master) && master.length > 0) {
        master.forEach(s => {
          (s.topics || []).forEach(t => {
            if (t.completed) {
              minutes += calcTopicMinutes(t);
              totalCompleted++;
            }
          });
        });
      }

      const { heatmap, weekly } = await buildHeatmapAndWeekly(new Date());

      const weekScheduled = weekly.reduce((s, d) => s + (d.scheduled || 0), 0);
      const weekCompleted = weekly.reduce((s, d) => s + (d.completed || 0), 0);

      // 3. Calculate Longest Streak 
      let longest = 0;
      let currLongest = 0;
      for (let i = 0; i < heatmap.length; i++) {
        // Use the simple check for historical longest streak
        if (heatmap[i].completed > 0) { 
          currLongest++;
          longest = Math.max(longest, currLongest);
        } else {
          currLongest = 0;
        }
      }

      // 4. Calculate Scores
      const recencyDays = (() => {
        if (!lastCompletionRaw) return 999;
        const last = new Date(lastCompletionRaw);
        const now = new Date();
        return Math.round((now - last) / MS_IN_DAY);
      })();
      const recencyFactor = clamp(1 - recencyDays / 14, 0, 1);
      const completionRatio = WEEKLY_GOAL === 0 ? (weekCompleted > 0 ? 1 : 0) : (weekCompleted / Math.max(1, WEEKLY_GOAL));
      const streakFactor = clamp(longest / 30, 0, 1);
      let productivity = PRODUCTIVITY_WEIGHTS.completionRatio * completionRatio + PRODUCTIVITY_WEIGHTS.streakFactor * streakFactor + PRODUCTIVITY_WEIGHTS.recency * recencyFactor;
      productivity = clamp(Math.round(productivity * 100));
      const dailyCompletions = weekly.map(d => d.completed || 0);
      const avg = dailyCompletions.reduce((s, v) => s + v, 0) / Math.max(1, dailyCompletions.length);
      const variance = dailyCompletions.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / Math.max(1, dailyCompletions.length);
      const steadiness = 1 / (1 + variance);
      let focus = completionRatio * 0.55 + steadiness * 0.35 + recencyFactor * 0.1;
      focus = clamp(Math.round(focus * 100));

      // 5. Weekly percent & animation setup
      const percent = Math.round((weeklyCount / Math.max(1, WEEKLY_GOAL)) * 100);

      if (percent !== currentPercentRef.current) {
        currentPercentRef.current = percent;
        Animated.timing(animatedProgress, {
          toValue: clamp(percent, 0, 100),
          duration: 450,
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      }

      try {
        animatedProgress.removeAllListeners && animatedProgress.removeAllListeners();
      } catch (e) { /* ignore */ }
      const listener = animatedProgress.addListener(({ value }) => {
        const v = Math.round(value);
        if (v !== animatedPercent) setAnimatedPercent(v);
      });

      // 6. Calculate and set current session streak
      await calculateSessionStreak();

      // 7. Update State
      if (opts.force || !sameNumber(totalMinutes, minutes)) setTotalMinutes(minutes);
      if (opts.force || !sameNumber(totalCompletedTopics, totalCompleted)) setTotalCompletedTopics(totalCompleted);
      if (opts.force || !sameNumber(totalScheduledWeek, weekScheduled)) setTotalScheduledWeek(weekScheduled);
      if (opts.force || !sameNumber(weeklyCompletedCount, weeklyCount)) setWeeklyCompletedCount(weeklyCount);
      if (opts.force || !sameNumber(longestStreak, longest)) setLongestStreak(longest);
      if (opts.force || !sameNumber(productivityScore, productivity)) setProductivityScore(productivity);
      if (opts.force || !sameNumber(focusScore, focus)) setFocusScore(focus);
      
      if (opts.force || !sameArrayJSON(heatmapData, heatmap)) setHeatmapData(heatmap);
      if (opts.force || !sameArrayJSON(weeklyData, weekly)) setWeeklyData(weekly);
      if (opts.force || !sameArrayJSON(todaySubjects, todays)) setTodaySubjects(todays);
      if (opts.force || !sameArrayJSON(pendingSubjects, pending)) setPendingSubjects(pending);

      setIsLoading(false);

      return listener;
    } catch (e) {
      console.error('Stats loadAll error', e);
      setIsLoading(false);
      return null;
    }
  }, [
    animatedProgress,
    heatmapData,
    weeklyData,
    todaySubjects,
    pendingSubjects,
    totalCompletedTopics,
    totalMinutes,
    totalScheduledWeek,
    weeklyCompletedCount,
    productivityScore,
    focusScore,
    longestStreak,
    animatedPercent,
    buildHeatmapAndWeekly,
    calculateSessionStreak,
  ]);

  // Listeners
  useEffect(() => {
    // 1. App State Listener (CRUCIAL FIX FOR PERSISTENCE)
    const handleAppStateChange = (nextAppState) => {
      // When the app goes into background/inactive state, save the current day's progress
      if (nextAppState.match(/inactive|background/)) {
        saveHistorySnapshot();
      }
      // When the app comes back, refresh everything (including streak calculation)
      if (nextAppState === 'active') {
        loadAll({ force: false });
      }
    };
    const appStateSub = AppState.addEventListener('change', handleAppStateChange);


    // 2. Device Event Emitter (For internal triggers, e.g., subject completion)
    let emitterSub;
    try {
      emitterSub = DeviceEventEmitter.addListener('STATS_SHOULD_REFRESH', () => {
        // Force save current state and then refresh display
        saveHistorySnapshot(); 
        loadAll({ force: true });
      });
    } catch (e) {
      console.warn('DeviceEventEmitter unavailable', e);
    }

    // 3. Initial load
    loadAll({ force: true });

    // 4. Cleanup
    return () => {
      if (appStateSub && appStateSub.remove) appStateSub.remove();
      if (emitterSub && emitterSub.remove) emitterSub.remove();
      else if (emitterSub) DeviceEventEmitter.removeListener && DeviceEventEmitter.removeListener('STATS_SHOULD_REFRESH', loadAll);
      try {
        animatedProgress.removeAllListeners && animatedProgress.removeAllListeners();
      } catch (e) { /* ignore */ }
    };
  }, [loadAll, animatedProgress]); // Dependencies include loadAll

  // derived circle offset
  const circleOffset = useMemo(() => {
    return circumference - (circumference * clamp(animatedPercent, 0, 100)) / 100;
  }, [animatedPercent]);

  // heatmap color ramp
  const heatColor = (completed, scheduled) => {
    if (scheduled === 0 && completed === 0) return '#f2f2f5';
    const ratio = scheduled === 0 ? (completed > 0 ? 1 : 0) : clamp(completed / scheduled, 0, 1);
    if (ratio <= 0.2) return '#efe9ff';
    if (ratio <= 0.4) return '#dcc7ff';
    if (ratio <= 0.6) return '#b99bff';
    if (ratio <= 0.8) return '#9866f0';
    return PRIMARY;
  };

  // small components
  const Summary = ({ icon, label, value }) => (
    <View style={styles.sumRow}>
      <View style={styles.sumIconWrap}>
        {icon ? <Image source={icon} style={styles.sumIcon} /> : <View style={styles.sumIconPlaceholder} />}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.sumLabel}>{label}</Text>
        <Text style={styles.sumValue}>{value}</Text>
      </View>
    </View>
  );

  const WeeklyRow = ({ row }) => {
    const isComplete = row.completed >= row.scheduled;
    const isToday = isoDate(new Date()) === row.iso;
    return (
      <View style={[styles.weekRow, isToday && styles.weekRowToday, row.nonStudy && styles.weekRowNonStudy]}>
        <Text style={[styles.weekDay, isToday && styles.weekDayToday]}>{row.dayLabel}</Text>
        {row.scheduled === 0 && row.completed === 0 ? (
          <Text style={styles.weekNonStudy}>REST</Text>
        ) : (
          <>
            <Text style={styles.weekNum}>{row.completed}</Text>
            <Text style={styles.weekNum}>{row.scheduled}</Text>
            <View style={[styles.statusPill, row.scheduled === 0 ? styles.statusNeutral : (isComplete ? styles.statusGood : styles.statusBad)]}>
              <Text style={styles.statusText}>{row.scheduled === 0 ? 'REST' : (isComplete ? 'Done' : 'Missed')}</Text>
            </View>
          </>
        )}
      </View>
    );
  };

  const suggestion = useMemo(() => {
    if (productivityScore >= 85 && focusScore >= 80) return 'Amazing — keep increasing challenge and maintain consistent start times.';
    if (productivityScore >= 60) return 'Good — focus on starting sessions reliably; schedule short recovery sessions if you miss days.';
    if (productivityScore >= 35) return 'Fair — pick 1 focused topic and finish it. Avoid multitasking during sessions.';
    return 'Start tiny: 25-45 minutes focused on one topic. Build habit daily.';
  }, [productivityScore, focusScore]);

  if (isLoading) {
    return (
      <View style={[styles.root, { padding: PADDING }]}>
        <View style={styles.loadingCard}>
          <Text style={styles.loadingText}>Loading stats…</Text>
        </View>
      </View>
    );
  }

  // ---------- RENDER ----------
  return (
    <ScrollView contentContainerStyle={[styles.root, { padding: PADDING }]}>
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            <Text style={styles.hTitle}>Study Stats</Text>
            <Text style={styles.hSubtitle}>Auto-synced from your sessions</Text>
          </View>

          <View style={styles.headerRight}>
            <Svg height={radius * 2 + 20} width={radius * 2 + 20} style={{ transform: [{ rotateZ: '-90deg' }] }}>
              <Circle cx={radius + 10} cy={radius + 10} r={radius} stroke="#f0eef7" strokeWidth={12} fill="none" />
              <Circle
                cx={radius + 10}
                cy={radius + 10}
                r={radius}
                stroke={PRIMARY}
                strokeWidth={12}
                strokeDasharray={circumference}
                strokeDashoffset={circleOffset}
                strokeLinecap="round"
                fill="none"
              />
            </Svg>

            <View style={styles.progressText}>
              <Text style={styles.progressNum}>{animatedPercent}%</Text>
              <Text style={styles.progressSmall}>This week</Text>
            </View>
          </View>
        </View>

        <View style={styles.summaryWrap}>
          <Summary icon={require('../assets/images/clock.png')} label="Minutes studied" value={`${totalMinutes} min`} />
          <Summary icon={require('../assets/images/book.png')} label="Topics done" value={totalCompletedTopics} />
          <Summary icon={require('../assets/images/goal.png')} label="Week scheduled" value={totalScheduledWeek} />
          {/* Display the calculated sessionStreak */}
          <Summary icon={require('../assets/images/trend.png')} label="Streak (days)" value={`${sessionStreak}`} />
        </View>

        <View style={styles.scoreRow}>
          <View style={styles.scoreCard}>
            <Text style={styles.scoreLabel}>Productivity</Text>
            <Text style={styles.scoreVal}>{productivityScore}<Text style={styles.scoreDen}>/100</Text></Text>
            <View style={styles.scoreBar}><View style={[styles.scoreFill, { width: `${productivityScore}%` }]} /></View>
          </View>

          <View style={styles.scoreCard}>
            <Text style={styles.scoreLabel}>Focus</Text>
            <Text style={styles.scoreVal}>{focusScore}<Text style={styles.scoreDen}>/100</Text></Text>
            <View style={styles.scoreBar}><View style={[styles.scoreFill, { width: `${focusScore}%` }]} /></View>
          </View>
        </View>

        <View style={styles.suggestion}>
          <Text style={styles.suggTitle}>Suggestion</Text>
          <Text style={styles.suggText}>{suggestion}</Text>
        </View>
      </View>

      {/* Weekly breakdown */}
      <Text style={styles.section}>Weekly Breakdown</Text>
      <View style={styles.weeklyCard}>
        <View style={[styles.weekRowHeader]}>
          <Text style={[styles.headerCell, { flex: 2 }]}>Day</Text>
          <Text style={styles.headerCell}>Done</Text>
          <Text style={styles.headerCell}>Goal</Text>
          <Text style={styles.headerCell}>Status</Text>
        </View>

        {weeklyData.map(w => <WeeklyRow key={w.iso} row={w} />)}
      </View>

      {/* Heatmap */}
      <Text style={[styles.section, { marginTop: 14 }]}>Activity Calendar — last {HEATMAP_DAYS} days</Text>
      <View style={styles.heatCard}>
        <View style={styles.heatGrid}>
          {heatmapData.map((cell, i) => {
            const bg = heatColor(cell.completed, cell.scheduled);
            return (
              <TouchableOpacity
                key={`${cell.date}-${i}`}
                style={styles.heatWrap}
                onPress={() => Alert.alert('Day', `${cell.date}\nScheduled: ${cell.scheduled}\nCompleted: ${cell.completed}\nPending (inferred): ${Math.max(0, (cell.scheduled || 0) - (cell.completed || 0))}`)}
                activeOpacity={0.8}
              >
                <View style={[styles.heatCell, { backgroundColor: bg }]} />
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.legend}>
          <Text style={styles.legendText}>Less</Text>
          <LinearGradient colors={['#efe9ff', '#b99bff', PRIMARY]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.legendGradient} />
          <Text style={styles.legendText}>More</Text>
        </View>
      </View>

      {/* Details */}
      <Text style={[styles.section, { marginTop: 12 }]}>Detailed Insights</Text>
      <View style={styles.details}>
        <View style={styles.detailRow}>
          <Text style={styles.detailKey}>Weekly completion</Text>
          <Text style={styles.detailVal}>{weeklyCompletedCount} / {WEEKLY_GOAL} sessions</Text>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailKey}>Pending sessions</Text>
          <Text style={styles.detailVal}>{pendingSubjects.length}</Text>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailKey}>Minutes done today</Text>
          <Text style={styles.detailVal}>{todaySubjects.reduce((s, sub) => s + (sub.topics?.[0]?.completed ? calcTopicMinutes(sub.topics[0]) : 0), 0)} min</Text>
        </View>

        <View style={styles.detailRow}>
          <Text style={styles.detailKey}>Data source</Text>
          <Text style={[styles.detailVal, { color: heatmapData.length >= HEATMAP_DAYS ? PRIMARY : '#ff7f50' }]}>{heatmapData.length >= HEATMAP_DAYS ? 'Detailed (history)' : 'Synthetic (today-only)'}</Text>
        </View>
      </View>

      {/* actions */}
      <View style={styles.actions}>
        <TouchableOpacity style={styles.btnPrimary} onPress={() => loadAll({ force: true })}>
          <Text style={styles.btnPrimaryText}>Refresh now</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.btnGhost} onPress={() => {
          Alert.alert('Data Persistence Tip', 'The streak is saved when the app is backgrounded. To force a checkpoint, press "Refresh now", or ensure you open the app after midnight.');
        }}>
          <Text style={styles.btnGhostText}>How to improve history</Text>
        </TouchableOpacity>
      </View>

      <View style={{ height: 32 }} />
    </ScrollView>
  );
};

// styles (unchanged visual appearance)
const styles = StyleSheet.create({
  root: { alignItems: 'center', backgroundColor: '#f7f7fb' },
  loadingCard: { marginTop: 20, width: '100%', backgroundColor: '#fff', padding: 18, borderRadius: 12, alignItems: 'center', elevation: 4 },
  loadingText: { color: '#666' },

  card: { width: '100%', marginTop: 12, backgroundColor: '#fff', borderRadius: 14, padding: 16, elevation: 6, shadowColor: PRIMARY, shadowOpacity: 0.06, shadowRadius: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerLeft: { flex: 1 },
  hTitle: { fontSize: 20, fontWeight: '900', color: '#222' },
  hSubtitle: { marginTop: 6, color: '#7d7d88', fontSize: 12 },
  headerRight: { width: radius * 2 + 20, height: radius * 2 + 20, alignItems: 'center', justifyContent: 'center' },
  progressText: { position: 'absolute', alignItems: 'center' },
  progressNum: { color: PRIMARY, fontSize: 26, fontWeight: '900' },
  progressSmall: { color: '#777', fontSize: 12 },

  summaryWrap: { marginTop: 12, borderTopWidth: 1, borderTopColor: '#f2f2f4', paddingTop: 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  sumRow: { width: '48%', flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  sumIconWrap: { width: 40, height: 40, borderRadius: 10, backgroundColor: '#fbf7ff', justifyContent: 'center', alignItems: 'center', marginRight: 10 },
  sumIcon: { width: 18, height: 18, tintColor: PRIMARY, resizeMode: 'contain' },
  sumIconPlaceholder: { width: 18, height: 18, backgroundColor: '#eee', borderRadius: 4 },
  sumLabel: { color: '#777', fontSize: 12 },
  sumValue: { fontSize: 14, fontWeight: '800', color: '#222', marginTop: 2 },

  scoreRow: { marginTop: 10, flexDirection: 'row', justifyContent: 'space-between' },
  scoreCard: { width: '48%', backgroundColor: '#fbf8ff', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#f0eefa' },
  scoreLabel: { fontSize: 11, color: PRIMARY, fontWeight: '800', textTransform: 'uppercase' },
  scoreVal: { fontSize: 20, fontWeight: '900', color: PRIMARY, marginTop: 6 },
  scoreDen: { fontSize: 12, color: '#999', fontWeight: '700' },
  scoreBar: { height: 6, backgroundColor: '#f1edf9', borderRadius: 6, marginTop: 8, overflow: 'hidden' },
  scoreFill: { height: '100%', backgroundColor: PRIMARY, borderRadius: 6 },

  suggestion: { marginTop: 12, backgroundColor: '#fff', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#f0eefa' },
  suggTitle: { color: PRIMARY, fontWeight: '800' },
  suggText: { marginTop: 6, color: '#333' },

  section: { width: '100%', marginTop: 12, fontSize: 15, fontWeight: '800', color: '#222' },

  weeklyCard: { width: '100%', marginTop: 8, borderRadius: 12, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 1, borderColor: '#f2f2f6' },
  weekRowHeader: { flexDirection: 'row', padding: 12, backgroundColor: PRIMARY, alignItems: 'center' },
  headerCell: { flex: 1, color: '#fff', fontWeight: '900', textAlign: 'center' },
  weekRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: '#fbfbfb' },
  weekRowToday: { backgroundColor: '#fbf8ff', borderLeftWidth: 4, borderLeftColor: PRIMARY },
  weekRowNonStudy: { backgroundColor: '#fafafa' },
  weekDay: { flex: 2, fontWeight: '700', color: '#333' },
  weekDayToday: { color: PRIMARY },
  weekNonStudy: { flex: 3, textAlign: 'center', color: '#9aa0aa', fontStyle: 'italic' },
  weekNum: { flex: 1, textAlign: 'center', color: '#333' },
  statusPill: { flex: 1.2, alignItems: 'center', justifyContent: 'center', paddingVertical: 6, borderRadius: 14, marginLeft: 6 },
  statusText: { fontWeight: '800' },
  statusGood: { backgroundColor: '#e8fff0' },
  statusBad: { backgroundColor: '#fff1f1' },
  statusNeutral: { backgroundColor: '#f3f3f3' },

  heatCard: { width: '100%', marginTop: 8, backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#f2f2f6' },
  heatGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  heatWrap: { width: `${100 / 7}%`, aspectRatio: 1, padding: 4 },
  heatCell: { flex: 1, borderRadius: 6 },
  legend: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  legendText: { color: '#777', fontSize: 12 },
  legendGradient: { flex: 1, height: 8, borderRadius: 8, marginHorizontal: 12 },

  details: { width: '100%', marginTop: 8, backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#f2f2f6' },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#fbfbfb' },
  detailKey: { color: '#555' },
  detailVal: { color: '#222', fontWeight: '700' },

  actions: { width: '100%', flexDirection: 'row', marginTop: 14, justifyContent: 'space-between' },
  btnPrimary: { flex: 1, backgroundColor: PRIMARY, paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginRight: 8 },
  btnPrimaryText: { color: '#fff', fontWeight: '900' },
  btnGhost: { flex: 1, backgroundColor: '#fff', paddingVertical: 12, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#eee' },
  btnGhostText: { color: PRIMARY, fontWeight: '800' },
});

export default Stats;