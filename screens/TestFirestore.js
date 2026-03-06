import React, { useState } from "react";
import { View, Text, TextInput, Button } from "react-native";
import { db } from "../firebase/firebaseConfig";
import { collection, addDoc } from "firebase/firestore";

export default function TestFirestore() {
  const [name, setName] = useState("");

  const saveData = async () => {
    try {
      await addDoc(collection(db, "students"), {
        name: name,
        createdAt: new Date(),
      });
      alert("Data saved!");
    } catch (error) {
      console.log(error);
      alert("Error saving data");
    }
  };

  return (
    <View style={{ padding: 20 }}>
      <Text style={{ fontSize: 20 }}>Add Student</Text>

      <TextInput
        placeholder="Enter name"
        value={name}
        onChangeText={setName}
        style={{
          borderWidth: 1,
          marginTop: 10,
          padding: 10,
          borderRadius: 5,
        }}
      />

      <Button title="Save to Firestore" onPress={saveData} />
    </View>
  );
}
