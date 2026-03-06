import React, { createContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import subjectsData from '../subjectsData'; // Assuming this imports an array of subjects

export const SubjectsContext = createContext();

const MASTER_STORAGE_KEY = 'masterSubjectsData';

export const SubjectsProvider = ({ children }) => {
    // 💡 State initialization is correct, assuming subjectsData is an array
    const [subjects, setSubjects] = useState(subjectsData);
    
    // --- Master Subject Loading Logic ---

    // Define the stable loading function
    const loadMasterSubjects = async () => {
        try {
            const storedSubjects = await AsyncStorage.getItem(MASTER_STORAGE_KEY);
            if (storedSubjects) {
                // Set state from storage
                setSubjects(JSON.parse(storedSubjects));
            } else {
                // Save initial data if nothing is in storage
                await AsyncStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(subjectsData));
                // Set state to initial data
                setSubjects(subjectsData); 
            }
        } catch (error) {
            console.error("Failed to load master subjects from storage:", error);
            // Fallback to initial data
            setSubjects(subjectsData);
        }
    };

    // Load master subjects on mount
    useEffect(() => {
        loadMasterSubjects();
    }, []);

    // Save master subjects to AsyncStorage whenever the state changes
    useEffect(() => {
        const saveMasterSubjects = async () => {
            // 🛑 CRITICAL CHECK: Ensure 'subjects' is an array before saving
            if (!subjects || !Array.isArray(subjects)) return;

            try {
                await AsyncStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(subjects));
            } catch (error) {
                console.error("Failed to save master subjects to storage:", error);
            }
        };
        saveMasterSubjects();
    }, [subjects]);


    // --- Core Logic ---

    const toggleTopicCompletion = (subjectName, topicName) => {
        setSubjects(prevSubjects =>
            // 🛑 CRITICAL CHECK: Ensure prevSubjects is an array before calling .map()
            (Array.isArray(prevSubjects) ? prevSubjects : []).map(subject => {
                if (subject.subject === subjectName) {
                    return {
                        ...subject,
                        topics: (Array.isArray(subject.topics) ? subject.topics : []).map(topic =>
                            topic.name === topicName
                                ? { ...topic, completed: !topic.completed }
                                : topic
                        ),
                    };
                }
                return subject;
            })
        );
    };
    
    return (
        <SubjectsContext.Provider
            value={{
                subjects,
                toggleTopicCompletion,
                loadMasterSubjects, // 👈 EXPOSED for use in Index.js
            }}
        >
            {children}
        </SubjectsContext.Provider>
    );
};