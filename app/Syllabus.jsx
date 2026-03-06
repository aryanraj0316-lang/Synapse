import React, { useState, useContext } from 'react'; // CORRECTED: Hooks must come from 'react'
import {
    View,
    Text,
    StyleSheet,
    Image,
    TouchableOpacity,
    FlatList,
    Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
// Ensure the context import is correct
import { SubjectsContext } from '../contexts/SubjectsContext';

const { width } = Dimensions.get('window');

// --- REVISED HELPER FUNCTION FOR DEEP, ABSOLUTE COLORS (UNCHANGED LOGIC) ---
/**
 * Calculates a smooth color transition based on percentage (0% to 100%).
 * Transitions from a deep, saturated Red (low) -> rich Gold (mid) -> deep, saturated Green (high).
 * This provides high contrast and a bold appearance.
 * @param {number} percent The completion percentage (0-100).
 * @returns {string} The CSS color string.
 */
const getColorForPercentage = (percent) => {
    // Normalize percentage to a 0.0 to 1.0 range
    const p = Math.max(0, Math.min(100, percent)) / 100;

    let r, g, b;

    // Define three key colors: Red (0%), Yellow (50%), Green (100%)
    
    // Deep, Saturated Red (0%): Red maxed, other channels minimized
    const redColor = { r: 250, g: 0, b: 0 }; 
    // Rich Gold/Mustard (50%): High Red and Green, low Blue
    const yellowColor = { r: 200, g: 200, b: 0 }; 
    // Deep, Saturated Green (100%): Green maxed, other channels minimized
    const greenColor = { r: 0, g: 200, b: 0 }; 

    if (p < 0.5) {
        // Interpolate from Red to Yellow
        const segmentProgress = p * 2; // Scales p from 0 to 1 for this segment
        r = Math.round(redColor.r + (yellowColor.r - redColor.r) * segmentProgress);
        g = Math.round(redColor.g + (yellowColor.g - redColor.g) * segmentProgress);
        b = Math.round(redColor.b + (yellowColor.b - redColor.b) * segmentProgress);
    } else {
        // Interpolate from Yellow to Green
        const segmentProgress = (p - 0.5) * 2; // Scales p from 0 to 1 for this segment
        r = Math.round(yellowColor.r + (greenColor.r - yellowColor.r) * segmentProgress);
        g = Math.round(yellowColor.g + (greenColor.g - yellowColor.g) * segmentProgress);
        b = Math.round(yellowColor.b + (greenColor.b - yellowColor.b) * segmentProgress);
    }

    return `rgb(${r}, ${g}, ${b})`;
};

const getSubjectStats = (subjectItem) => {
    if (!subjectItem.topics || subjectItem.topics.length === 0) {
        return { completed: 0, total: 0, percentage: 0 };
    }
    const total = subjectItem.topics.length;
    const completed = subjectItem.topics.filter(t => t.completed).length;
    const percentage = Math.round((completed / total) * 100);
    return { completed, total, percentage };
};
// ----------------------------

export default function Syllabus() {
    const router = useRouter();
    const { subjects, toggleTopicCompletion } = useContext(SubjectsContext);

    const [expandedSubject, setExpandedSubject] = useState(null);
    const [expandedTopic, setExpandedTopic] = useState(null);

    const toggleSubject = subjectName => {
        setExpandedSubject(prev => (prev === subjectName ? null : subjectName));
        setExpandedTopic(null);
    };

    const toggleTopic = topicName => {
        setExpandedTopic(prev => (prev === topicName ? null : topicName));
    };

    const handleDonePress = (subjectName, topicName) => {
        toggleTopicCompletion(subjectName, topicName);
    };

    const handleReviseClick = (subjectName, topicName = null, allDoneTopics = null) => {
        router.push({
            pathname: '/RevisePage',
            params: {
                subject: subjectName,
                topic: topicName,
                allDoneTopics: allDoneTopics
            },
        });
    };

    return (
        <View style={styles.container}>
            {/* Header */}
            <View style={styles.headerContainer}>
                <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                    <Image
                        source={require('../assets/images/leftArrow.png')}
                        style={styles.backIcon}
                    />
                </TouchableOpacity>

                <LinearGradient
                    colors={['#9007EE', '#8400DD', '#6726d8ff']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.gradient}
                >
                    <Text style={styles.title}>SYLLABUS</Text>
                </LinearGradient>
            </View>

            {/* Subject List */}
            <FlatList
                data={subjects}
                contentContainerStyle={{ paddingBottom: 80 }}
                keyExtractor={item => item.subject}
                renderItem={({ item: subjectItem }) => {
                    const stats = getSubjectStats(subjectItem);
                    const doneTopics = subjectItem.topics
                        .filter(t => t.completed)
                        .map(t => t.name)
                        .join(',');
                    const hasDoneTopics = doneTopics.length > 0;

                    return (
                        <View style={styles.subjectContainer}>
                            <TouchableOpacity onPress={() => toggleSubject(subjectItem.subject)}>
                                <View
                                    style={[
                                        styles.itemContainer,
                                        expandedSubject === subjectItem.subject && styles.selectedSubject,
                                    ]}
                                >
                                    <View>
                                        <Text
                                            style={[
                                                styles.itemText,
                                                expandedSubject === subjectItem.subject && styles.selectedSubjectText,
                                            ]}
                                        >
                                            {subjectItem.subject}
                                        </Text>

                                        {expandedSubject === subjectItem.subject && (
                                            <Text style={styles.subjectStatsText}>
                                                {`${stats.completed}/${stats.total} topics done (${stats.percentage}%)`}
                                            </Text>
                                        )}
                                    </View>

                                    {expandedSubject === subjectItem.subject ? (
                                        hasDoneTopics ? (
                                            <TouchableOpacity
                                                onPress={() => handleReviseClick(
                                                    subjectItem.subject,
                                                    null,
                                                    doneTopics
                                                )}
                                            >
                                                <Text style={[styles.reviseButtonText, styles.reviseSubjectText]}>
                                                    REVISE
                                                </Text>
                                            </TouchableOpacity>
                                        ) : (
                                            <View style={{ width: 60 }} />
                                        )
                                    ) : (
                                        <Text style={[
                                            styles.percentageText,
                                            { color: getColorForPercentage(stats.percentage) }
                                        ]}>
                                            {`${stats.percentage}%`}
                                        </Text>
                                    )}
                                </View>
                            </TouchableOpacity>

                            {expandedSubject === subjectItem.subject && (
                                <View style={styles.chapterList}>
                                    {subjectItem.topics.map((topic, index) => (
                                        <View key={index}>
                                            <TouchableOpacity
                                                onPress={() => toggleTopic(topic.name)}
                                                style={[
                                                    styles.chapterItem,
                                                    expandedTopic === topic.name && styles.selectedTopic,
                                                    expandedTopic === topic.name && { borderBottomWidth: 0 }
                                                ]}
                                            >
                                                <Text
                                                    style={
                                                        topic.completed
                                                            ? styles.chapterNumberDone
                                                            : styles.chapterNumberNotDone
                                                    }
                                                >
                                                    {index + 1}
                                                </Text>
                                                <Text
                                                    style={[
                                                        styles.chapterName,
                                                        expandedTopic === topic.name && { fontWeight: '600', color: '#009805d1' }
                                                    ]}
                                                >
                                                    {topic.name}
                                                </Text>
                                            </TouchableOpacity>

                                            {expandedTopic === topic.name && (
                                                <View style={[
                                                    styles.topicButtonsContainer,
                                                    index < subjectItem.topics.length - 1 && { borderBottomWidth: 1, borderBottomColor: '#f2f2f2' }
                                                ]}>
                                                    <TouchableOpacity
                                                        onPress={() => handleReviseClick(subjectItem.subject, topic.name)}
                                                        style={styles.topicButton}
                                                    >
                                                        <Text style={styles.reviseButtonText}>Revise</Text>
                                                    </TouchableOpacity>
                                                    <TouchableOpacity
                                                        onPress={() => handleDonePress(subjectItem.subject, topic.name)}
                                                        style={[
                                                            styles.topicButton,
                                                            { backgroundColor: topic.completed ? '#dc3545' : '#0dd116ff' },
                                                        ]}
                                                    >
                                                        <Text style={styles.doneButtonText}>{topic.completed ? 'Undo' : 'Done'}</Text>
                                                    </TouchableOpacity>
                                                </View>
                                            )}
                                        </View>
                                    ))}
                                </View>
                            )}
                        </View>
                    );
                }}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#fff',
    },
    headerContainer: {
        height: 120,
        width: '100%',
        position: 'relative',
    },
    gradient: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
    title: {
        fontSize: 24,
        fontWeight: 'bold',
        color: '#fff',
        marginTop: 40,
    },
    backButton: {
        position: 'absolute',
        top: 60,
        left: 20,
        zIndex: 1,
        padding: 5,
    },
    backIcon: {
        width: 20,
        height: 20,
        tintColor: '#fff',
    },
    subjectContainer: {
        marginHorizontal: 15,
        marginBottom: 10,
        borderRadius: 8,
        backgroundColor: '#ffffffff',
    },
    itemContainer: {
        padding: 15,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        borderRadius: 8,
    },
    selectedSubject: {
        backgroundColor: '#ebe6f9ff',
        borderRadius: 8,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
    },
    itemText: {
        fontSize: 16,
        fontWeight: '600',
        color: '#333',
    },
    selectedSubjectText: {
        color: '#6726d8ff',
        fontWeight: '900'
    },
    percentageText: {
        fontSize: 16,
        fontWeight: '900',
    },
    subjectStatsText: {
        fontSize: 12,
        fontWeight: '500',
        color: '#815da7ff',
        marginTop: 4,
    },
    reviseSubjectText: {
        color: '#1e00ffff',
        fontWeight: '700',
        fontSize: 16,
    },
    chapterList: {
        paddingHorizontal: 10,
        paddingBottom: 10,
    },
    chapterItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 10,
        borderBottomWidth: 1,
        borderBottomColor: '#f2f2f2',
    },
    selectedTopic: {
        backgroundColor: '#efffe6ff',
    },
    chapterNumberDone: {
        fontSize: 14,
        fontWeight: '900',
        width: 30,
        textAlign: 'center',
        color: '#00c000ff',
    },
    chapterNumberNotDone: {
        fontSize: 14,
        fontWeight: '600',
        width: 30,
        textAlign: 'center',
        color: '#808080',
    },
    chapterName: {
        fontSize: 14,
        color: '#555',
        flex: 1,
        marginLeft: 10,
    },
    topicButtonsContainer: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        paddingVertical: 8,
        paddingHorizontal: 10,
        backgroundColor: '#efffe6ff',
    },
    topicButton: {
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 4,
        marginLeft: 8,
        backgroundColor: '#0037ffff',
    },
    reviseButtonText: {
        color: '#ffffffff',
        fontWeight: '600',
    },
    doneButtonText: {
        color: '#fff',
        fontWeight: '600',
    },
});