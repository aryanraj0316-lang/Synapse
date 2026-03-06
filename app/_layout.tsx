import { Stack } from 'expo-router';
import { SubjectsProvider } from '../contexts/SubjectsContext';

export default function Layout() {
  return (
    <SubjectsProvider>
      <Stack screenOptions={{ animation: 'none' }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen
          name="Syllabus"
          options={{
            headerShown: false,
            animation: 'none',
            presentation: 'transparentModal',
          }}
        />
        <Stack.Screen
          name="RevisePage"
          options={{
            headerShown: false,
            animation: 'none',
            presentation: 'transparentModal',
          }}
        />
      </Stack>
    </SubjectsProvider>
  );
}
