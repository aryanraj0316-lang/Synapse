//Revision Page
import React, { useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    TouchableOpacity,
    Modal,
    TextInput,
    Animated,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SubjectsContext } from '../contexts/SubjectsContext';
import { Ionicons } from '@expo/vector-icons';

const RevisePage = () => {
    const router = useRouter();
    const { subjects } = useContext(SubjectsContext);
    // MODIFIED: Destructure the new parameter
    const { subject, topic, allDoneTopics } = useLocalSearchParams();

    const [settingsVisible, setSettingsVisible] = useState(false);
    const [customQna, setCustomQna] = useState('');
    const [customOneWord, setCustomOneWord] = useState('');
    const [generatedQuestions, setGeneratedQuestions] = useState([]);
    const [expandedIndexes, setExpandedIndexes] = useState([]);

    const fadeAnim = useRef(new Animated.Value(0)).current;

    const selectedSubject = subjects.find(s => s.subject === subject);

    if (!selectedSubject) {
        return (
            <View style={styles.centered}>
                <Text style={styles.errorText}>Subject not found.</Text>
                <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
                    <Text style={styles.backButtonText}>Go Back</Text>
                </TouchableOpacity>
            </View>
        );
    }

    // NEW: Parse the list of done topics if provided
    const doneTopicsList = useMemo(() => {
        if (allDoneTopics) {
            return allDoneTopics.split(',');
        }
        return null;
    }, [allDoneTopics]);

    // MODIFIED: collect all questions and ATTACH topicName to each question
    const allQuestions = useMemo(() => {
        let qnaQuestions = [];
        let oneWordQuestions = [];

        const filterAndMapQuestions = (topicItem) => {
            if (topicItem.questions) {
                // Map QnA questions and attach topicName
                const qna = (topicItem.questions.qna || []).map(q => ({
                    ...q,
                    topicName: topicItem.name, // <-- ATTACH TOPIC NAME HERE
                }));
                qnaQuestions.push(...qna);

                // Map One-word questions and attach topicName
                const oneWord = (topicItem.questions.oneWord || []).map(q => ({
                    ...q,
                    topicName: topicItem.name, // <-- ATTACH TOPIC NAME HERE
                }));
                oneWordQuestions.push(...oneWord);
            }
        };

        if (topic) {
            // Case 1: Single Topic Revision
            const selectedTopic = selectedSubject.topics.find(t => t.name === topic);
            if (selectedTopic) {
                filterAndMapQuestions(selectedTopic);
            }

        } else if (doneTopicsList && doneTopicsList.length > 0) {
            // Case 2: Subject Revision (only completed topics)
            selectedSubject.topics.forEach(t => {
                // Check if the topic is in the list of done topics
                if (doneTopicsList.includes(t.name)) {
                    filterAndMapQuestions(t);
                }
            });
        } else {
            // Case 3: Subject Revision (All topics - fallback if doneTopicsList isn't set)
            selectedSubject.topics.forEach(t => {
                filterAndMapQuestions(t);
            });
        }

        return { qnaQuestions, oneWordQuestions };
    }, [selectedSubject, topic, doneTopicsList]); // Include doneTopicsList in dependency array

    const shuffleArray = arr => arr.sort(() => Math.random() - 0.5);

    const handleGenerateQuestions = (qnaCount, oneWordCount) => {
        const availableQna = [...allQuestions.qnaQuestions];
        const availableOneWord = [...allQuestions.oneWordQuestions];

        let finalQna = shuffleArray(availableQna).slice(0, qnaCount);
        let finalOneWord = shuffleArray(availableOneWord).slice(0, oneWordCount);

        // If QnA is less than requested, fill remaining from One-word
        if (finalQna.length < qnaCount) {
            const remaining = qnaCount - finalQna.length;
            const extraFromOneWord = shuffleArray(
                availableOneWord.filter(q => !finalOneWord.includes(q))
            ).slice(0, remaining);
            finalQna = finalQna.concat(extraFromOneWord);
        }

        // If One-word is less than requested, fill remaining from QnA
        if (finalOneWord.length < oneWordCount) {
            const remaining = oneWordCount - finalOneWord.length;
            const extraFromQna = shuffleArray(
                availableQna.filter(q => !finalQna.includes(q))
            ).slice(0, remaining);
            finalOneWord = finalOneWord.concat(extraFromQna);
        }

        const combined = shuffleArray([
            ...finalQna.map(q => ({ ...q, type: 'QnA' })),
            ...finalOneWord.map(q => ({ ...q, type: 'OneWord' })),
        ]);

        setGeneratedQuestions(combined);
        setExpandedIndexes([]);
        setSettingsVisible(false);

        fadeAnim.setValue(0);
        Animated.timing(fadeAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
        }).start();
    };

    useEffect(() => {
        // Only run if the subject is found and questions are available
        if (selectedSubject) {
            handleGenerateQuestions(5, 5);
        }
    }, [selectedSubject, doneTopicsList]); // Rerun when subject or doneTopicsList changes

    const toggleExpand = index => {
        setExpandedIndexes(prev =>
            prev.includes(index)
                ? prev.filter(i => i !== index)
                : [...prev, index]
        );
    };

    const handleCustomGenerate = () => {
        const qnaCount = parseInt(customQna) || 0;
        const oneWordCount = parseInt(customOneWord) || 0;
        handleGenerateQuestions(qnaCount, oneWordCount);
    };
    
    // Determine the correct title for the Revision Page
    const revisionTitle = useMemo(() => {
        if (topic) return topic;
        if (doneTopicsList && doneTopicsList.length > 0) return `Completed Topics (${doneTopicsList.length})`;
        return 'All Topics';
    }, [topic, doneTopicsList]);

    // Check if we are doing a subject-level (mixed) revision
    // This is true if 'topic' is null/undefined AND we have multiple done topics or are revising all topics.
    const isSubjectLevelRevision = !topic;


    return (
        <View style={styles.container}>
            {/* Header */}
            <LinearGradient colors={['#7b00ff', '#490179ff']} style={styles.header}>
                {/* Left: Back */}
                <TouchableOpacity onPress={() => router.back()} style={styles.iconButton}>
                    <Ionicons name="arrow-back" size={26} color="#fff" />
                </TouchableOpacity>

                {/* Center: Titles (Left-aligned multiline) */}
                <View style={styles.titleContainer}>
                    <Text style={styles.subjectLine} numberOfLines={3}>
                        {subject}
                    </Text>
                    <Text style={styles.topicLine} numberOfLines={3}>
                        {revisionTitle} {/* Use the computed revision title */}
                    </Text>
                </View>

                {/* Right: Settings */}
                <TouchableOpacity onPress={() => setSettingsVisible(true)} style={styles.iconButton}>
                    <Ionicons name="settings-outline" size={26} color="#fff" />
                </TouchableOpacity>
            </LinearGradient>

            {/* Paper Content */}
            <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
                <ScrollView contentContainerStyle={{ padding: 15 }}>
                    {generatedQuestions.length === 0 ? (
                        <Text style={styles.emptyQuestionsText}>
                            No questions available for revision in the selected scope.
                            {doneTopicsList?.length === 0 && ` You haven't marked any topics as done in ${subject}.`}
                        </Text>
                    ) : (
                        generatedQuestions.map((item, index) => (
                            <View key={index} style={styles.paperCard}>
                                <TouchableOpacity onPress={() => toggleExpand(index)}>
                                    <Text style={styles.paperQuestion}>
                                        Q{index + 1}. ({item.type}) {item.question}
                                    </Text>
                                </TouchableOpacity>

                                {expandedIndexes.includes(index) && (
                                    <View style={styles.answerBox}>
                                        <Text style={styles.answerText}>Ans: {item.answer}</Text>
                                        
                                        {/* MODIFIED: Conditionally Display Topic/Chapter Name */}
                                        {isSubjectLevelRevision && (
                                            <Text style={styles.topicNameText}>
                                                Chapter: {item.topicName}
                                            </Text>
                                        )}
                                    </View>
                                )}
                            </View>
                        ))
                    )}
                    <View style={styles.footerSpace} />
                </ScrollView>
            </Animated.View>

            {/* Settings Modal (omitted for brevity, no change needed) */}
            <Modal visible={settingsVisible} transparent animationType="fade">
                <View style={styles.modalOverlay}>
                    <View style={styles.modalContent}>
                        <Text style={styles.modalTitle}>Select Question Set</Text>

                        {[
                            { label: '5 QnA + 5 One-word', q: 5, o: 5 },
                            { label: '5 QnA + 10 One-word', q: 5, o: 10 },
                            { label: '10 QnA + 10 One-word', q: 10, o: 10 },
                        ].map((opt, idx) => (
                            <TouchableOpacity
                                key={idx}
                                style={styles.optionButton}
                                onPress={() => handleGenerateQuestions(opt.q, opt.o)}
                            >
                                <View style={styles.gradientBtn}>
                                    <Text style={styles.optionText}>{opt.label}</Text>
                                </View>
                            </TouchableOpacity>
                        ))}

                        <View style={styles.customSection}>
                            <Text style={styles.modalSubtitle}>Custom Set:</Text>
                            <View style={styles.customInputRow}>
                                <TextInput
                                    placeholder="QnA"
                                    style={styles.input}
                                    keyboardType="numeric"
                                    value={customQna}
                                    onChangeText={setCustomQna}
                                />
                                <TextInput
                                    placeholder="One-word"
                                    style={styles.input}
                                    keyboardType="numeric"
                                    value={customOneWord}
                                    onChangeText={setCustomOneWord}
                                />
                                <TouchableOpacity onPress={handleCustomGenerate}>
                                    <LinearGradient colors={['#7E00FF', '#B833FF']} style={styles.generateBtn}>
                                        <Text style={styles.generateBtnText}>Go</Text>
                                    </LinearGradient>
                                </TouchableOpacity>
                            </View>
                        </View>

                        <TouchableOpacity onPress={() => setSettingsVisible(false)} style={styles.closeButton}>
                            <Text style={styles.closeButtonText}>Close</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </Modal>
        </View>
    );
};

// --- STYLES ---

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#fff' },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 60,
        paddingBottom: 15,
        paddingHorizontal: 15,
        elevation: 8,
    },
    iconButton: { width: 40, alignItems: 'center' },
    titleContainer: { flex: 1, paddingHorizontal: 10 },
    subjectLine: {
        fontSize: 17,
        fontWeight: '700',
        color: '#fff',
        textAlign: 'left',
        flexWrap: 'wrap',
    },
    topicLine: {
        fontSize: 14,
        fontWeight: '500',
        color: '#e0d4ff',
        textAlign: 'left',
        flexWrap: 'wrap',
        marginTop: 3,
    },
    paperCard: { backgroundColor: '#fff', padding: 12, marginBottom: 10 },
    paperQuestion: { fontSize: 15, color: '#1A1A1A', lineHeight: 22, fontWeight: '500' },
    answerBox: {
        marginTop: 8,
        backgroundColor: '#f7ebf99a',
        borderLeftWidth: 4,
        borderLeftColor: '#7E00FF',
        padding: 10,
        borderRadius: 6,
    },
    answerText: { color: '#4A148C', fontSize: 15, lineHeight: 22, fontWeight: '600' },
    // STYLE FOR TOPIC NAME
    topicNameText: {
        color: '#7E00FF',
        fontSize: 12,
        marginTop: 5,
        fontStyle: 'italic',
        borderTopWidth: 1,
        borderTopColor: '#d1c4e9',
        paddingTop: 5,
    },
    // END NEW STYLE
    modalOverlay: { flex: 1, justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.4)', padding: 20 },
    modalContent: { backgroundColor: '#fff', borderRadius: 15, padding: 20, elevation: 8 },
    modalTitle: { fontSize: 22, fontWeight: '700', textAlign: 'center', color: '#000000ff', marginBottom: 20 },
    optionButton: { borderRadius: 10, marginBottom: 10, overflow: 'hidden' },
    gradientBtn: { paddingVertical: 12, alignItems: 'center', backgroundColor:'#ffffffff', borderWidth:1, borderColor:'#646161ff'},
    optionText: { color: '#000000ff', fontSize: 16, fontWeight: '600' },
    customSection: { marginTop: 15 },
    customInputRow: { flexDirection: 'row', alignItems: 'center' },
    input: { flex: 1, backgroundColor: '#F3E5F5', borderRadius: 10, padding: 10, marginRight: 8, fontSize: 15, borderWidth: 1, borderColor: '#D1C4E9' },
    generateBtn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10 },
    generateBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
    closeButton: { marginTop: 20, backgroundColor: '#E0E0E0', padding: 12, borderRadius: 10 },
    closeButtonText: { textAlign: 'center', color: '#333', fontWeight: '600' },
    footerSpace: { height: 80 },
    errorText: { color: 'red', fontSize: 16, fontWeight: '600' },
    backButton: { marginTop: 20, backgroundColor: '#9007EE', padding: 12, borderRadius: 8 },
    backButtonText: { color: '#fff', fontWeight: '700' },
    // NEW style for when no questions are loaded
    emptyQuestionsText: {
        fontSize: 16,
        color: '#6c757d',
        textAlign: 'center',
        paddingVertical: 40,
        backgroundColor: '#f8f9fa',
        borderRadius: 8,
        margin: 15,
    },
});

export default RevisePage;