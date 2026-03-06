// Subjects.js
import {
    StyleSheet,
    Text,
    View,
    Pressable,
    Animated,
    Easing,
    Modal,
} from 'react-native';
import React, { useState, useRef, useMemo, useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';

const darkenColor = (hex, amount = 20) => {
    const hexValue = hex.startsWith('#') ? hex.slice(1, 7) : hex.slice(0, 6);
    let num = parseInt(hexValue, 16);
    let r = Math.max(0, ((num >> 16) & 0xFF) - amount);
    let g = Math.max(0, ((num >> 8) & 0xFF) - amount);
    let b = Math.max(0, (num & 0xFF) - amount);
    return `rgb(${r},${g},${b})`;
};

const Subjects = React.memo(({ subject, topics, onUpdateCompletion, isPendingSession = false, bgColor, id, isExtraAdded, onUndoExtraAdded }) => {
    const navigation = useNavigation();
    const [showPopup, setShowPopup] = useState(false);
    const animation = useRef(new Animated.Value(0)).current;

    const randomTopic = topics && topics.length > 0 ? topics[0] : null;
    const boxColor = bgColor || '#999999a2';
    const pointerColor = useMemo(() => darkenColor(boxColor, 5), [boxColor]);
    const isCompleted = randomTopic?.completed ?? false;
    const statusDotColor = boxColor;

    const openPopup = useCallback(() => {
        if (!randomTopic) return;
        animation.setValue(0);
        setShowPopup(true);
        Animated.timing(animation, {
            toValue: 1,
            duration: 300,
            easing: Easing.out(Easing.ease),
            useNativeDriver: true,
        }).start();
    }, [animation, randomTopic]);

    // FIX: Added callback and timeout to ensure Modal closes before parent state update
    const closePopup = useCallback((callback = () => {}) => {
        Animated.timing(animation, {
            toValue: 0,
            duration: 150, // Slightly increased duration for smoother close
            easing: Easing.in(Easing.ease),
            useNativeDriver: true,
        }).start(() => {
            setShowPopup(false);
            // Execute the callback after the animation completes and Modal is hidden
            if (typeof callback === 'function') {
                // Short timeout to ensure the Modal is completely off the screen
                setTimeout(callback, 50); 
            }
        });
    }, [animation]);

    const popupStyle = {
        opacity: animation,
        transform: [
            {
                scale: animation.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.8, 1],
                }),
            },
        ],
    };

    const handleButtonPress = useCallback(() => {
        if (!randomTopic || !onUpdateCompletion) return;
        
        if (!isCompleted) {
            // Define the action to be taken after the modal closes
            const completionAction = () => {
                if (isPendingSession) {
                    onUpdateCompletion(subject, randomTopic.name, id);
                } else {
                    const newTopics = [{ ...randomTopic, completed: true }];
                    onUpdateCompletion(subject, newTopics);
                }
            };
            
            // Close the popup and pass the action as a callback
            closePopup(completionAction);

        } else {
            // If already completed, navigate immediately after closing popup
            const revisionAction = () => {
                navigation.navigate('RevisePage', {
                    subject,
                    topic: randomTopic.name,
                });
            };
            closePopup(revisionAction);
        }
    }, [isCompleted, isPendingSession, randomTopic, onUpdateCompletion, subject, id, closePopup, navigation]);

    if (!randomTopic) return null;

    return (
        <View>
            <Pressable onPress={openPopup}>
                <View style={[styles.subjectContainerRough, { backgroundColor: boxColor }]}>
                    <View style={[styles.subjectContainer, isCompleted && { borderColor: '#4CAF50' }]}>
                        <View style={[styles.pointer, { backgroundColor: statusDotColor }]} />
                        <Text style={styles.subjectTitle}>{subject}</Text>
                        {randomTopic && <Text style={styles.topicTitle}>{randomTopic.name}</Text>}

                        {isCompleted && !isPendingSession && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', position: 'absolute', right: 15, top: 45 }}>
                                <Text style={styles.doneText}>Done</Text>
                            </View>
                        )}

                        {!isCompleted && isExtraAdded && onUndoExtraAdded && (
                            <View style={{ position: 'absolute', right: 15, top: 45 }}>
                                <Pressable onPress={onUndoExtraAdded} style={styles.undoButton}>
                                    <Text style={styles.undoText}>Undo</Text>
                                </Pressable>
                            </View>
                        )}

                        {!isCompleted && isPendingSession && (
                            <Text style={styles.pendingText}>Pending</Text>
                        )}
                    </View>
                </View>
            </Pressable>

            <Modal
                visible={showPopup}
                transparent
                animationType="fade"
                onRequestClose={() => closePopup()}
            >
                <View style={styles.overlay}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => closePopup()} />
                    <Animated.View style={[styles.popup, popupStyle]}>
                        <Text style={styles.popupTitle}>{`${subject} Details`}</Text>
                        {randomTopic && <Text>{`Topic: ${randomTopic.name}`}</Text>}
                        <Text style={{ marginTop: 10 }}>{`Status: ${isCompleted ? 'Completed' : 'Pending'}`}</Text>

                        <View style={styles.buttonRow}>
                            <Pressable
                                onPress={handleButtonPress} // This calls the logic with the delayed close
                                style={[
                                    styles.reviseButton,
                                    {
                                        backgroundColor: isCompleted ? '#0033ff' : '#11cb07',
                                        borderColor: isCompleted ? '#2942d3' : '#09ac00',
                                    },
                                ]}
                            >
                                <Text style={styles.buttonText}>{isCompleted ? 'Revise' : 'Done'}</Text>
                            </Pressable>

                            <Pressable onPress={() => closePopup()} style={styles.closeButton}>
                                <Text style={styles.buttonText}>Close</Text>
                            </Pressable>
                        </View>
                    </Animated.View>
                </View>
            </Modal>
        </View>
    );
});

export default Subjects;

const styles = StyleSheet.create({
    subjectContainerRough: {
        width: 320,
        height: 100,
        borderRadius: 14,
        marginVertical: 5,
    },
    subjectContainer: {
        position: 'absolute',
        top: -1,
        right: -0.5,
        width: '99%',
        height: '102%',
        backgroundColor: '#fff',
        borderRadius: 14,
        borderWidth: 1,
        borderLeftWidth: 0,
        borderColor: '#6867694f',
    },
    pointer: {
        top: 26,
        left: 20,
        height: 8,
        width: 8,
        borderRadius: 10,
    },
    subjectTitle: {
        position: 'absolute',
        fontWeight: '700',
        color: '#815da7ff',
        top: 20,
        left: 35,
    },
    topicTitle: {
        position: 'absolute',
        fontWeight: '700',
        fontSize: 12,
        color: '#1d2127',
        top: 45,
        left: 35,
        width: 200,
    },
    doneText: {
        fontWeight: '700',
        color: '#4CAF50',
    },
    pendingText: {
        position: 'absolute',
        right: 15,
        top: 45,
        fontWeight: '700',
        color: '#ff9d00c9',
    },
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.3)',
        justifyContent: 'center',
        alignItems: 'center',
    },
    popup: {
        backgroundColor: '#fff',
        top: 135,
        height: 270,
        borderRadius: 16,
        padding: 20,
        width: '85%',
        elevation: 5,
    },
    popupTitle: {
        fontWeight: '600',
        fontSize: 16,
        marginBottom: 15,
    },
    buttonRow: {
        flexDirection: 'row',
        justifyContent: 'space-evenly',
        marginTop: 40,
    },
    closeButton: {
        height: 70,
        width: 120,
        backgroundColor: '#9900ff',
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 15,
        borderWidth: 2,
        borderColor: '#00800b4a',
        elevation: 5,
    },
    reviseButton: {
        height: 70,
        width: 120,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 15,
        borderWidth: 2,
        elevation: 5,
    },
    buttonText: {
        fontWeight: '600',
        color: '#fff',
    },
    undoButton: {
        marginLeft: 10,
        backgroundColor: '#ff5252',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 8,
    },
    undoText: {
        color: '#fff',
        fontWeight: '600',
        fontSize: 12,
    },
});