//This is main file
import Stats from '@/components/Stats';
import Subjects from '@/components/Subjects';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  DeviceEventEmitter,
  Dimensions,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SubjectsContext } from '../contexts/SubjectsContext';

const { width, height } = Dimensions.get('window');

const colorsForBoxes = [
  '#5c61e4a2', '#d849ffa8', '#00ccffa8', '#ff57c1b1',
  '#ff9d00c9', '#347834ad', '#85275bc7',
];

const getRandomColor = () => colorsForBoxes[Math.floor(Math.random() * colorsForBoxes.length)];
const getDistinctColor = (excludeColor) => {
  if (colorsForBoxes.length <= 1) return colorsForBoxes[0];
  let color;
  do { color = getRandomColor(); } while (color === excludeColor);
  return color;
};

const normalizeName = (s = '') => (typeof s === 'string' ? s.trim().toLowerCase() : '');
const shuffleArray = (arr) => {
  const a = Array.isArray(arr) ? [...arr] : [];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const HEATMAP_DAYS = 35;
const WEEKLY_GOAL = 12;
const ANTI_PAIR_SUBJECTS = [['hindi', 'sanskrit']];

const PERSISTENCE_KEYS = {
  DAILY_STATUS: 'dailySessionStatus',
};

// NEW: pick the next sequential incomplete topic (first incomplete)
const getNextTopicForSubject = (masterSubject) => {
  if (!masterSubject || !Array.isArray(masterSubject.topics)) return null;
  const next = masterSubject.topics.find((t) => !t.completed);
  if (!next) return null;
  return { subject: masterSubject.subject, topics: [{ name: next.name, completed: false }] };
};

const persistTodays = async (dateKey, subjectsArray) => {
  try {
    await AsyncStorage.setItem('todaysSubjects', JSON.stringify({ date: dateKey, subjects: subjectsArray }));
    await AsyncStorage.setItem('lastDate', dateKey);
    try { DeviceEventEmitter.emit('STATS_SHOULD_REFRESH'); } catch (e) { }
  } catch (e) { console.error('persistTodays error', e); }
};

const persistPending = async (pendingArray) => {
  try {
    await AsyncStorage.setItem('pendingSubjects', JSON.stringify(pendingArray));
    try { DeviceEventEmitter.emit('STATS_SHOULD_REFRESH'); } catch (e) { }
  } catch (e) { console.error('persistPending error', e); }
};

const persistWeeklyCount = async (count) => {
  try {
    await AsyncStorage.setItem('weeklyCompletedCount', String(count));
    try { DeviceEventEmitter.emit('STATS_SHOULD_REFRESH'); } catch (e) { }
  } catch (e) { console.error('persistWeeklyCount error', e); }
};

// UPDATED: Week starts on Monday (0=Mon, 6=Sun)
const getStartOfWeek = (date) => {
  const d = new Date(date);
  const day = d.getDay(); // 0=Sun, 1=Mon,...6=Sat
  const diff = day === 0 ? -6 : 1 - day; // if Sunday (0), go back 6 days, else back to Monday
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d.toISOString().split('T')[0];
};

// --- NEW STREAK LOGIC FUNCTIONS ---
const getDateKey = (date) => date.toISOString().split('T')[0];

const getDailyStatusRecords = async () => {
  try {
    const rawData = await AsyncStorage.getItem(PERSISTENCE_KEYS.DAILY_STATUS);
    return rawData ? JSON.parse(rawData) : {}; 
  } catch (e) {
    console.error('getDailyStatusRecords error', e);
    return {};
  }
};

const persistDailyStatus = async (dateKey, status) => {
  try {
    const records = await getDailyStatusRecords();
    records[dateKey] = status;
    await AsyncStorage.setItem(PERSISTENCE_KEYS.DAILY_STATUS, JSON.stringify(records));
  } catch (e) {
    console.error('persistDailyStatus error', e);
  }
};

const calculateStreak = async (currentDate) => {
  const records = await getDailyStatusRecords();
  let streak = 0;
  let currentDatePointer = new Date(currentDate);
  currentDatePointer.setHours(0, 0, 0, 0);

  currentDatePointer.setDate(currentDatePointer.getDate() - 1);

  while (true) {
    const dateKey = getDateKey(currentDatePointer);
    const status = records[dateKey];
    const dayOfWeek = currentDatePointer.getDay();

    if (!status || status.hasPending) {
      if (dayOfWeek === 0) {
      } else {
        break;
      }
    } else if (status.completedAtLeastOne && !status.hasPending) {
      streak++;
    } else if (!status.completedAtLeastOne && !status.hasPending) {
      if (dayOfWeek !== 0) {
        break;
      }
    }

    currentDatePointer.setDate(currentDatePointer.getDate() - 1);

    const maxDays = new Date(currentDate);
    maxDays.setDate(maxDays.getDate() - 90);
    if (currentDatePointer < maxDays) break;
  }

  return streak;
};
// --- END NEW STREAK LOGIC FUNCTIONS ---

const Index = () => {
  const { subjects: masterSubjectsData = [], toggleTopicCompletion, loadMasterSubjects } = useContext(SubjectsContext || {});

  const [selectedSubjects, setSelectedSubjects] = useState([]);
  const [pendingSubjects, setPendingSubjects] = useState([]);
  const [completedMin, setCompletedMin] = useState(0);
  const [showAddSubjectOption, setShowAddSubjectOption] = useState(false);
  const [totalMin, setTotalMin] = useState(0);
  const [sessionStreak, setSessionStreak] = useState(0);

  const [weeklyCompletedCount, setWeeklyCompletedCount] = useState(0);
  const weeklyTotalCount = WEEKLY_GOAL;
  const weeklyPercentCompleted = weeklyTotalCount > 0 ? Math.floor((weeklyCompletedCount / weeklyTotalCount) * 100) : 0;
  const [lastWeekResetDate, setLastWeekResetDate] = useState(null);
  const [hasReachedWeeklyLimit, setHasReachedWeeklyLimit] = useState(false);

  const [activeTab, setActiveTab] = useState('Today');
  const [currentDate, setCurrentDate] = useState(new Date());

  const [todayCompletedCount, setTodayCompletedCount] = useState(0);

  const percentCompleted = totalMin > 0 ? Math.floor((completedMin / totalMin) * 100) : weeklyPercentCompleted;

  const scrollY = useRef(new Animated.Value(0)).current;
  const headerTranslate = scrollY.interpolate({ inputRange: [0, 130], outputRange: [0, -130], extrapolate: 'clamp' });
  const headerOpacity = scrollY.interpolate({ inputRange: [0, 30], outputRange: [1, 0], extrapolate: 'clamp' });
  const scaleAnim = useRef(new Animated.Value(1)).current;

  const hasAntiPair = (subjects) => {
    const norms = subjects.map(s => normalizeName(s));
    return ANTI_PAIR_SUBJECTS.some(pair => pair.every(p => norms.includes(p)));
  };

  const pickTodaysSubjects = useCallback(() => {
    const day = currentDate.getDay();
    if (day === 0) return [];
    if (hasReachedWeeklyLimit) return [];

    // candidates are master subjects with at least one incomplete topic
    const candidates = masterSubjectsData.filter(ms => ms.topics.some(t => !t.completed));
    if (candidates.length === 0) return [];

    const slotsLeft = Math.max(0, weeklyTotalCount - weeklyCompletedCount);
    const desired = Math.min(2, slotsLeft, candidates.length);
    const shuffled = shuffleArray(candidates);

    let chosen = [];
    const MAX_ATTEMPTS = 8;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const pickMasters = shuffled.slice(0, desired);
      // change here: pick the next sequential (first incomplete) topic for each master
      const picked = pickMasters.map(ms => getNextTopicForSubject(ms)).filter(Boolean);
      if (picked.length === desired && !hasAntiPair(picked.map(p => normalizeName(p.subject)))) {
        chosen = picked;
        break;
      }
    }

    // fallback: if not found through attempts, try a deterministic single-pass pick
    if (chosen.length === 0) {
      const deterministic = [];
      for (let i = 0; i < shuffled.length && deterministic.length < desired; i++) {
        const n = getNextTopicForSubject(shuffled[i]);
        if (n) deterministic.push(n);
      }
      if (deterministic.length === desired && !hasAntiPair(deterministic.map(p => normalizeName(p.subject)))) {
        chosen = deterministic;
      } else {
        // final fallback: accept first 'desired' picks irrespective of anti-pair (avoid empty)
        chosen = deterministic.slice(0, desired);
      }
    }

    if (chosen.length === 1) chosen[0].bgColor = getRandomColor();
    else if (chosen.length === 2) {
      const c1 = getRandomColor();
      const c2 = getDistinctColor(c1);
      chosen[0].bgColor = c1;
      chosen[1].bgColor = c2;
    }

    return chosen;
  }, [currentDate, masterSubjectsData, weeklyCompletedCount, hasReachedWeeklyLimit]);

  const loadWeeklyProgress = useCallback(async () => {
    try {
      const storedWeeklyCount = await AsyncStorage.getItem('weeklyCompletedCount');
      const storedLastReset = await AsyncStorage.getItem('lastWeekResetDate');
      const startOfCurrentWeek = getStartOfWeek(currentDate);

      let completedCount = storedWeeklyCount ? parseInt(storedWeeklyCount, 10) : 0;
      let lastReset = storedLastReset;

      if (lastReset !== startOfCurrentWeek) {
        completedCount = 0;
        lastReset = startOfCurrentWeek;
        await AsyncStorage.multiSet([
          ['lastWeekResetDate', lastReset],
          ['weeklyCompletedCount', '0'],
        ]);
        setWeeklyCompletedCount(0);
        setHasReachedWeeklyLimit(false);
      } else {
        setWeeklyCompletedCount(completedCount);
        setHasReachedWeeklyLimit(completedCount >= weeklyTotalCount);
      }
      setLastWeekResetDate(lastReset);
    } catch (error) {
      console.error('Error loading weekly progress:', error);
      setWeeklyCompletedCount(0);
      setHasReachedWeeklyLimit(false);
    }
  }, [currentDate]);

  const handleUpdateSubjectCompletion = useCallback(
    async (subjectName, updatedTopics) => {
      if (!updatedTopics || updatedTopics.length === 0) return;
      const topicName = updatedTopics[0].name;
      const isCompleted = updatedTopics[0].completed;

      if (toggleTopicCompletion) toggleTopicCompletion(subjectName, topicName);

      let updatedSubjects;
      setSelectedSubjects((prevSubjects) => {
        updatedSubjects = prevSubjects.map((sub) => {
          if (sub.subject === subjectName) {
            return { ...sub, topics: updatedTopics };
          }
          return sub;
        });
        return updatedSubjects;
      });

      if (isCompleted) {
        setWeeklyCompletedCount((prev) => {
          if (prev >= weeklyTotalCount) return prev;
          const newCount = prev + 1;
          AsyncStorage.setItem('weeklyCompletedCount', newCount.toString());
          persistWeeklyCount(newCount);
          if (newCount >= weeklyTotalCount) setHasReachedWeeklyLimit(true);
          return newCount;
        });
      }

      const todayDate = currentDate.toISOString().split('T')[0];
      await AsyncStorage.setItem(
        'todaysSubjects',
        JSON.stringify({ date: todayDate, subjects: updatedSubjects })
      );

      const hadIncompleteToday = updatedSubjects.some((sub) => sub.topics?.[0] && !sub.topics[0].completed);
      const currentPendingRaw = await AsyncStorage.getItem('pendingSubjects');
      const currentPending = currentPendingRaw ? JSON.parse(currentPendingRaw) : [];
      const hasPending = hadIncompleteToday || currentPending.length > 0;
      const hadCompletedToday = updatedSubjects.some((sub) => sub.topics?.[0] && sub.topics[0].completed);
      await persistDailyStatus(todayDate, { hasPending, completedAtLeastOne: hadCompletedToday });
      const streak = await calculateStreak(currentDate);
      setSessionStreak(streak);
    },
    [currentDate, toggleTopicCompletion]
  );

  const handlePendingCompletion = useCallback(
    async (subjectName, completedTopicName) => {
      if (toggleTopicCompletion) toggleTopicCompletion(subjectName, completedTopicName);
      let updatedPending;
      setPendingSubjects((prev) => {
        updatedPending = prev.filter((sub) => !(sub.subject === subjectName && sub.topics[0]?.name === completedTopicName));
        AsyncStorage.setItem('pendingSubjects', JSON.stringify(updatedPending));
        persistPending(updatedPending);
        return updatedPending;
      });
      setWeeklyCompletedCount((prev) => {
        if (prev >= weeklyTotalCount) return prev;
        const newCount = prev + 1;
        AsyncStorage.setItem('weeklyCompletedCount', newCount.toString());
        persistWeeklyCount(newCount);
        if (newCount >= weeklyTotalCount) setHasReachedWeeklyLimit(true);
        return newCount;
      });

      const todayDate = currentDate.toISOString().split('T')[0];
      const todaySubjectsRaw = await AsyncStorage.getItem('todaysSubjects');
      const todaySubjects = todaySubjectsRaw ? JSON.parse(todaySubjectsRaw).subjects : [];
      const hadIncompleteToday = todaySubjects.some((sub) => sub.topics?.[0] && !sub.topics[0].completed);
      const hasPending = hadIncompleteToday || updatedPending.length > 0;
      const hadCompletedToday = todaySubjects.some((sub) => sub.topics?.[0] && sub.topics[0].completed);
      await persistDailyStatus(todayDate, { hasPending, completedAtLeastOne: hadCompletedToday });
      const streak = await calculateStreak(currentDate);
      setSessionStreak(streak);
    },
    [toggleTopicCompletion, currentDate]
  );

  const loadSubjects = useCallback(async () => {
    if (!masterSubjectsData || masterSubjectsData.length === 0) return;
    try {
      const storedRaw = await AsyncStorage.getItem('todaysSubjects');
      const storedPendingRaw = await AsyncStorage.getItem('pendingSubjects');
      const storedDate = await AsyncStorage.getItem('lastDate');
      const todayDate = currentDate.toISOString().split('T')[0];

      let oldPending = storedPendingRaw ? JSON.parse(storedPendingRaw) : [];
      let todaySubjects;

      if (storedDate && storedDate !== todayDate && storedRaw) {
        const parsedPreviousDaySubjects = JSON.parse(storedRaw);

        const hadIncompleteToday = parsedPreviousDaySubjects.subjects.some(
          (sub) => sub.topics?.[0] && !sub.topics[0].completed
        );
        const hadCompletedToday = parsedPreviousDaySubjects.subjects.some(
          (sub) => sub.topics?.[0] && sub.topics[0].completed
        );

        await persistDailyStatus(storedDate, {
          hasPending: hadIncompleteToday || oldPending.length > 0,
          completedAtLeastOne: hadCompletedToday,
        });

        let newPending = [];
        parsedPreviousDaySubjects.subjects.filter(Boolean).forEach((subject) => {
          const topic = subject.topics?.[0];
          if (topic && !topic.completed) {
            newPending.push({ ...subject, bgColor: subject.bgColor || getRandomColor() });
          }
        });
        const combinedPending = [...oldPending.filter(Boolean), ...newPending];
        await AsyncStorage.setItem('pendingSubjects', JSON.stringify(combinedPending));
        setPendingSubjects(combinedPending);

        if (!hasReachedWeeklyLimit) {
          todaySubjects = pickTodaysSubjects();
          setSelectedSubjects(todaySubjects);
          await AsyncStorage.setItem('todaysSubjects', JSON.stringify({ date: todayDate, subjects: todaySubjects }));
        } else {
          setSelectedSubjects([]);
        }

      } else if (storedRaw && storedDate === todayDate) {
        const parsed = JSON.parse(storedRaw);
        todaySubjects = parsed.subjects.filter(Boolean);
        setSelectedSubjects(todaySubjects);
        setPendingSubjects(oldPending.filter(Boolean));

        const hadIncompleteToday = todaySubjects.some((sub) => sub.topics?.[0] && !sub.topics[0].completed);
        const hadCompletedToday = todaySubjects.some((sub) => sub.topics?.[0] && sub.topics[0].completed);
        await persistDailyStatus(todayDate, {
          hasPending: hadIncompleteToday || oldPending.length > 0,
          completedAtLeastOne: hadCompletedToday,
        });
      } else {
        setPendingSubjects(oldPending.filter(Boolean));
        if (!hasReachedWeeklyLimit) {
          todaySubjects = pickTodaysSubjects();
          setSelectedSubjects(todaySubjects);
          await AsyncStorage.setItem('todaysSubjects', JSON.stringify({ date: todayDate, subjects: todaySubjects }));
        } else {
          setSelectedSubjects([]);
        }
      }

      await AsyncStorage.setItem('lastDate', todayDate);
      await loadWeeklyProgress();

      const streak = await calculateStreak(currentDate);
      setSessionStreak(streak);

    } catch (error) {
      console.error('Error loading subjects:', error);
      setSelectedSubjects([]);
      setPendingSubjects([]);
      setWeeklyCompletedCount(0);
      setHasReachedWeeklyLimit(false);
      await AsyncStorage.setItem('lastDate', currentDate.toISOString().split('T')[0]);
    }
  }, [currentDate, masterSubjectsData, loadWeeklyProgress, pickTodaysSubjects, hasReachedWeeklyLimit]);

  useEffect(() => {
    loadSubjects();
  }, [currentDate, masterSubjectsData, loadSubjects]);

  useEffect(() => {
    if (!Array.isArray(selectedSubjects)) {
      setTodayCompletedCount(0);
      return;
    }
    const count = selectedSubjects.reduce((acc, s) => {
      const topic = s?.topics?.[0];
      return acc + (topic && topic.completed ? 1 : 0);
    }, 0);
    setTodayCompletedCount(count);
  }, [selectedSubjects, currentDate]);

  const saveCurrentSubjects = async () => {
    const todayDate = currentDate.toISOString().split('T')[0];
    await AsyncStorage.setItem('todaysSubjects', JSON.stringify({ date: todayDate, subjects: selectedSubjects }));
  };

  const advanceDay = async () => {
    await saveCurrentSubjects();
    const nextDay = new Date(currentDate);
    nextDay.setDate(nextDay.getDate() + 1);
    setCurrentDate(nextDay);
  };

  const clearAllStorage = async () => {
    Alert.alert(
      'Clear All Data?',
      "This will reset your master syllabus progress, today's sessions, pending sessions, weekly progress, and streak data. Continue?",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          onPress: async () => {
            try {
              await AsyncStorage.multiRemove([
                'masterSubjects',
                'todaysSubjects',
                'pendingSubjects',
                'lastDate',
                'weeklyCompletedCount',
                'lastWeekResetDate',
                'dailySessionStatus',
              ]);
              setSelectedSubjects([]);
              setPendingSubjects([]);
              setWeeklyCompletedCount(0);
              setHasReachedWeeklyLimit(false);
              setSessionStreak(0);
              setCurrentDate(new Date());
              if (loadMasterSubjects) await loadMasterSubjects();
              loadSubjects();
            } catch (e) {
              console.error('Failed to clear AsyncStorage:', e);
            }
          },
          style: 'destructive',
        },
      ]
    );
  };

  const handleAddAdditionalSubject = useCallback(async () => {
    try {
      const availableMasters = masterSubjectsData.filter(ms => ms.topics.some(t => !t.completed));
      if (!availableMasters || availableMasters.length === 0) return;

      const alreadyToday = selectedSubjects.map(s => normalizeName(s.subject || ''));
      const candidates = availableMasters.filter(ms => !alreadyToday.includes(normalizeName(ms.subject)));

      const source = candidates.length > 0 ? candidates : availableMasters;
      const pickedMaster = source[Math.floor(Math.random() * source.length)];
      // changed: pick the next sequential incomplete topic
      const topic = pickedMaster.topics.find(t => !t.completed);
      if (!topic) return;

      const newItem = {
        subject: pickedMaster.subject,
        topics: [{ name: topic.name, completed: false }],
        bgColor: getRandomColor(),
        isExtraAdded: true,
      };

      const updated = [...selectedSubjects, newItem];
      setSelectedSubjects(updated);
      await AsyncStorage.setItem('todaysSubjects', JSON.stringify({ date: currentDate.toISOString().split('T')[0], subjects: updated }));
      persistTodays(currentDate.toISOString().split('T')[0], updated);
    } catch (e) {
      console.error('handleAddAdditionalSubject error', e);
    }
  }, [masterSubjectsData, selectedSubjects, currentDate]);

  const handleUndoExtraAddedSubject = useCallback(async (subjectName) => {
    try {
      const updated = selectedSubjects.filter(s => !(s.isExtraAdded && s.subject === subjectName));
      setSelectedSubjects(updated);
      await AsyncStorage.setItem('todaysSubjects', JSON.stringify({ date: currentDate.toISOString().split('T')[0], subjects: updated }));
      persistTodays(currentDate.toISOString().split('T')[0], updated);
    } catch (e) {
      console.error('handleUndoExtraAddedSubject error', e);
    }
  }, [selectedSubjects, currentDate]);

  const initialContentHeight = height * 0.28 + height * 0.04;
  const date = currentDate.getDate();
  const month = currentDate.toLocaleString('default', { month: 'short' });
  const year = currentDate.getFullYear();

  function getOrdinalSuffix(d) {
    if (d === 11 || d === 12 || d === 13) return 'th';
    switch (d % 10) {
      case 1: return 'st';
      case 2: return 'nd';
      case 3: return 'rd';
      default: return 'th';
    }
  }

  const handlePressIn = () => Animated.spring(scaleAnim, { toValue: 0.8, useNativeDriver: true }).start();
  const handlePressOut = () => Animated.spring(scaleAnim, { toValue: 1, useNativeDriver: true }).start();

  return (
    <View style={{ flex: 1 }}>

      <Text style={styles.fixedHeaderText}>Synapse</Text>
      <Text style={styles.dateText}>{`${currentDate.toLocaleString('default', { weekday: 'long' })}, ${date}${getOrdinalSuffix(date)} of ${month}, ${year}`}</Text>
      

      <Animated.View
        style={[{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 100, height: height * 0.28 },
        { transform: [{ translateY: headerTranslate }] }]}
      >
        <LinearGradient
          colors={['#9007EE', '#8400DD', '#6726d8ff']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}
        >
          <Animated.View style={{ width: '100%', alignItems: 'center' }}>
            <Animated.View style={[styles.headerIcon, { opacity: headerOpacity }]}>
              <Pressable
                onPress={() => router.push('/Syllabus')}
                onPressIn={handlePressIn}
                onPressOut={handlePressOut}
                style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
              >
                <Animated.Image
                  source={require('../assets/images/open-book.png')}
                  style={[styles.icon, { transform: [{ scale: scaleAnim }] }]}
                />
              </Pressable>
            </Animated.View>

            <View style={styles.rowContainer}>
              {['Done', 'Sessions', 'Total'].map((label, index) => {
                let value, icon;
                if (label === 'Done') {
                  value = todayCompletedCount;
                  icon = require('../assets/images/open-book.png');
                } else if (label === 'Sessions') {
                  value = selectedSubjects.length;
                  icon = require('../assets/images/book.png');
                } else {
                  value = totalMin < 60 ? `${totalMin.toFixed(0)} min` : `${(totalMin / 60).toFixed(1)} hrs`;
                  icon = require('../assets/images/trend.png');
                }
                return (
                  <View
                    key={index}
                    style={{ borderRadius: 12, overflow: 'hidden', marginHorizontal: 9, width: '27%', height: '90%' }}
                  >
                    <Animated.View style={[styles.subHeader, { opacity: headerOpacity }]}>
                      <Image source={icon} style={styles.lowerIcon} />
                      <Text style={styles.subHeaderText}>{label}</Text>
                      <Text style={{ position: 'absolute', top: 35, color: '#fff', fontWeight: '600' }}>{value}</Text>
                    </Animated.View>
                  </View>
                );
              })}
            </View>
          </Animated.View>
        </LinearGradient>
      </Animated.View>

      <Animated.View
        style={[styles.tabs, { position: 'absolute', top: height * 0.28, zIndex: 101 }, { transform: [{ translateY: headerTranslate }] }]}
      >
        {['Today', 'Stats', 'History'].map((tab) => (
          <TouchableOpacity
            key={tab}
            onPress={() => setActiveTab(tab)}
            style={{ flex: 1, alignItems: 'center' }}
          >
            <Text style={[styles.tabsText, activeTab === tab && { color: '#6726d8ff', fontWeight: '600' }]}>{tab}</Text>
          </TouchableOpacity>
        ))}
      </Animated.View>

      <Animated.ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: initialContentHeight, paddingBottom: 100 }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
        bounces={false}
      >
        {activeTab === 'Today' && (
          <>
            <View style={styles.middleSection}>
              <View style={styles.dailyGoal}>
                <Image source={require('../assets/images/goal.png')} style={styles.goalIcon} />
                <Text
                  style={{
                    fontWeight: '500',
                    fontSize: 15,
                    color: '#815da7ff',
                    marginLeft: 60,
                    marginBottom: 0,
                    top: -20,
                  }}
                >
                  Weekly Goal
                </Text>
                <Text
                  style={{ color: '#000', fontWeight: '500', marginLeft: 60, marginTop: 0, top: -20 }}
                >{`${weeklyCompletedCount} / ${weeklyTotalCount} subjects`}</Text>

                <View style={{ width: '100%', alignItems: 'center', marginBottom: 10, top: -10 }}>
                  <View
                    style={{ width: '88%', height: 10, backgroundColor: '#ced4daff', borderRadius: 10 }}
                  >
                    <View
                      style={[
                        { height: '100%', backgroundColor: '#000' },
                        weeklyPercentCompleted >= 100
                          ? { width: '100%', borderRadius: 10 }
                          : { width: `${weeklyPercentCompleted}%`, borderBottomRightRadius: 0, borderTopRightRadius: 0 },
                      ]}
                    />
                  </View>
                </View>

                <Text
                  style={{
                    color: '#815da7ff',
                    fontWeight: '900',
                    alignSelf: 'flex-end',
                    marginRight: width * 0.05,
                    marginTop: 0,
                    top: -60,
                  }}
                >
                  {`${weeklyPercentCompleted}%`}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => setShowAddSubjectOption((prev) => !prev)}
              style={{ marginLeft: 25, marginBottom: 8, top: 0, alignSelf: 'flex-start' }}
            >
              <Text style={{ color: '#000', fontWeight: '500', fontSize: 14 }}>
                {"Today's Sessions"}
              </Text>
            </Pressable>

            {showAddSubjectOption && (
              <Pressable
                onPress={handleAddAdditionalSubject}
                style={({ pressed }) => [
                  styles.addButton,
                  { opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={styles.addButtonText}>➕ Add Subject</Text>
              </Pressable>
            )}

            <View style={styles.footer}>
              {selectedSubjects
                .filter(item => item?.topics?.length)
                .map((item, index) => (
                  <Subjects
                    key={`${item.subject}-${item.topics[0]?.name}-${index}`}
                    subject={item.subject}
                    topics={item.topics}
                    onUpdateCompletion={handleUpdateSubjectCompletion}
                    isPendingSession={false}
                    bgColor={item.bgColor}
                    isExtraAdded={item.isExtraAdded}
                    onUndoExtraAdded={
                      item.isExtraAdded && item.topics[0] && !item.topics[0].completed
                        ? () => handleUndoExtraAddedSubject(item.subject)
                        : undefined
                    }
                  />
                ))}
            </View>

            {pendingSubjects.length > 0 && (
              <>
                <Text
                  style={{ color: '#000', fontWeight: '500', marginLeft: 25, fontSize: 14, marginBottom: 8 }}
                >
                  {`Pending Session${pendingSubjects.length > 1 ? 's' : ''}${pendingSubjects.length > 1 ? ` (${pendingSubjects.length})` : ''}`}
                </Text>

                <View style={styles.footer}>
                  {pendingSubjects
                    .filter(item => item?.topics?.length)
                    .map((item, index) => (
                      <Subjects
                        key={`pending-${item.subject}-${item.topics[0]?.name}-${index}`}
                        subject={item.subject}
                        topics={item.topics}
                        onUpdateCompletion={handlePendingCompletion}
                        isPendingSession={true}
                        bgColor={item.bgColor}
                      />
                    ))}
                </View>
              </>
            )}
          </>
        )}

        {activeTab === 'Stats' && (
          <View style={{ zIndex: 20 }}>
            <Stats percentCompleted={percentCompleted} completedMin={completedMin} sessionStreak={sessionStreak} />
          </View>
        )}

        {activeTab === 'History' && (
          <View style={styles.middleSection}>
            <Text style={{ fontSize: 18, fontWeight: '600', color: '#000' }}>History Tab Content</Text>
          </View>
        )}
      </Animated.ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  testButtonsContainer: {
    position: 'absolute',
    top: 105,
    right: width * 0.05,
    zIndex: 200,
    width: 120,
  },
  fixedHeaderText: {
    position: 'absolute',
    top: 50,
    left: width * 0.08,
    color: 'white',
    fontWeight: '700',
    fontSize: 24,
    zIndex: 200,
  },
  dateText: {
    position: 'absolute',
    color: '#a36cdfff',
    fontWeight: '600',
    fontSize: 12,
    top: 83,
    left: width * 0.085,
    zIndex: 200,
  },
  headerIcon: {
    position: 'absolute',
    height: '40%',
    width: '13%',
    backgroundColor: '#8F44E1',
    borderRadius: 12,
    top: -70,
    right: width * 0.05,
  },
  rowContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 30,
    height: 80,
  },
  icon: {
    position: 'absolute',
    height: '59%',
    width: '50%',
    backgroundColor: '#9044e135',
    top: height * 0.01,
    right: width * 0.035,
    tintColor: '#ffffffb7',
  },
  subHeader: {
    height: '90%',
    width: '100%',
    backgroundColor: '#8F44E1',
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    elevation: 6,
    paddingTop: 10,
  },
  subHeaderText: {
    fontWeight: '700',
    fontSize: 14,
    color: '#b585e7ff',
    marginLeft: 6,
  },
  lowerIcon: {
    marginTop: 4,
    height: 12,
    width: 12,
    tintColor: '#ffffffb7',
  },
  tabs: {
    height: '4%',
    width: '100%',
    backgroundColor: '#ebe9ecff',
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    borderBottomColor: '#cabcbc57',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabsText: {
    fontWeight: '500',
  },
  middleSection: {
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  dailyGoal: {
    justifyContent: 'center',
    height: 110,
    width: '90%',
    backgroundColor: '#cdc9f06b',
    borderRadius: 18,
    paddingTop: 30,
    paddingBottom: 20,
    paddingHorizontal: 5,
    marginBottom: 20,
  },
  goalIcon: {
    marginTop: 10,
    height: 30,
    width: 30,
    tintColor: '#8F44E1',
    top: 15,
    left: 20,
  },
  footer: {
    width: '100%',
    alignItems: 'center',
    paddingBottom: 0,
    marginBottom: 15,
  },
  addButton: {
    alignSelf: 'flex-start',
    marginLeft: 25,
    marginBottom: 15,
    paddingVertical: 8,
    paddingHorizontal: 15,
    borderRadius: 8,
    backgroundColor: '#ab6fecff',
    elevation: 2,
  },
  addButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
});

export default Index;
 