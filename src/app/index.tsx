import { Camera } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Button,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { supabase } from "../../lib/supabase";
// ─── Types ───────────────────────────────────────────────────────────────────
interface Coordinates {
  latitude: number;
  longitude: number;
}

// ─── Component ───────────────────────────────────────────────────────────────
export default function Index() {
  const [image, setImage] = useState<string | null>(null);
  const [location, setLocation] = useState<Coordinates | null>(null);
  const [loading, setLoading] = useState(false);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);

  // ── 1. Open Camera ──────────────────────────────────────────────────────
  const openCamera = async () => {
    const { granted } = await Camera.requestCameraPermissionsAsync();
    if (!granted) {
      Alert.alert("Permission required", "Camera permission is required!");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7, // slightly compressed to keep uploads fast
    });

    if (!result.canceled) {
      setImage(result.assets[0].uri);
      setUploadedUrl(null); // reset previous upload info
    }
  };

  // ── 2. Open Gallery ─────────────────────────────────────────────────────
  const openGallery = async () => {
    const { granted } =
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!granted) {
      Alert.alert("Permission required", "Gallery permission is required!");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });

    if (!result.canceled) {
      setImage(result.assets[0].uri);
      setUploadedUrl(null);
    }
  };

  // ── 3. Get Geolocation ──────────────────────────────────────────────────
  const getLocation = async (): Promise<Coordinates | null> => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Permission required",
        "Location permission is required to tag the photo!"
      );
      return null;
    }

    const loc = await Location.getCurrentPositionAsync({});
    const coords: Coordinates = {
      latitude: loc.coords.latitude,
      longitude: loc.coords.longitude,
    };
    setLocation(coords);
    return coords;
  };

  // ── 4. Upload image to Supabase Storage ─────────────────────────────────
  const uploadImageToStorage = async (uri: string): Promise<string> => {
    // Convert URI → Blob
    const response = await fetch(uri);
    const blob = await response.blob();

    const fileName = `photo-${Date.now()}.jpeg`;
    const filePath = `camera/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("images") // bucket name – create this in Supabase Storage
      .upload(filePath, blob, {
        contentType: "image/jpeg",
        upsert: false,
      });

    if (uploadError) throw uploadError;

    // Get a public URL for the uploaded file
    const { data } = supabase.storage.from("images").getPublicUrl(filePath);
    return data.publicUrl;
  };

  // ── 5. Insert record into Supabase DB ───────────────────────────────────
  const saveToDatabase = async (
    coords: Coordinates,
    imageUrl: string
  ): Promise<void> => {
    const { error } = await supabase.from("photo").insert([
      {
        latitude: coords.latitude.toString(),
        longitude: coords.longitude.toString(),
        image_url: imageUrl,
      },
    ]);

    if (error) throw error;
  };

  // ── 6. Main "Save to Supabase" action ───────────────────────────────────
  const saveToSupabase = async () => {
    if (!image) {
      Alert.alert("No image", "Please take or select a photo first.");
      return;
    }

    setLoading(true);
    try {
      // Get location (or reuse the one already fetched)
      const coords = location ?? (await getLocation());
      if (!coords) {
        setLoading(false);
        return;
      }

      // Upload image → storage
      const imageUrl = await uploadImageToStorage(image);
      setUploadedUrl(imageUrl);

      // Save metadata → database
      await saveToDatabase(coords, imageUrl);

      Alert.alert("Success ✅", "Photo and location saved to Supabase!");
    } catch (err: any) {
      console.error(err);
      Alert.alert("Error", err?.message ?? "Failed to save data.");
    } finally {
      setLoading(false);
    }
  };

  // ── 7. Fetch location only (standalone button) ──────────────────────────
  const handleGetLocation = async () => {
    const coords = await getLocation();
    if (coords) {
      Alert.alert(
        "Location Retrieved",
        `Lat: ${coords.latitude.toFixed(6)}\nLon: ${coords.longitude.toFixed(6)}`
      );
    }
  };

  // ─── Render ──────────────────────────────────────────────────────────────
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>📸 Photo + Location → Supabase</Text>

      {/* ── Camera & Gallery Buttons ── */}
      <View style={styles.row}>
        <View style={styles.buttonWrap}>
          <Button title="OPEN CAMERA" onPress={openCamera} color="#0070f3" />
        </View>
        <View style={styles.buttonWrap}>
          <Button title="OPEN GALLERY" onPress={openGallery} color="#6c757d" />
        </View>
      </View>

      {/* ── Preview selected image ── */}
      {image && (
        <Image source={{ uri: image }} style={styles.preview} />
      )}

      {/* ── Location Button ── */}
      <View style={styles.section}>
        <Button
          title="📍 GET CURRENT LOCATION"
          onPress={handleGetLocation}
          color="#28a745"
        />
      </View>

      {/* ── Show retrieved coordinates ── */}
      {location && (
        <View style={styles.coordBox}>
          <Text style={styles.coordText}>
            🌐 Latitude: {location.latitude.toFixed(6)}
          </Text>
          <Text style={styles.coordText}>
            🌐 Longitude: {location.longitude.toFixed(6)}
          </Text>
        </View>
      )}

      {/* ── Save to Supabase Button ── */}
      <View style={styles.section}>
        {loading ? (
          <ActivityIndicator size="large" color="#0070f3" />
        ) : (
          <Button
            title="☁️ SAVE TO SUPABASE"
            onPress={saveToSupabase}
            color="#6f42c1"
          />
        )}
      </View>

      {/* ── Confirmation of upload ── */}
      {uploadedUrl && (
        <View style={styles.successBox}>
          <Text style={styles.successText}>✅ Uploaded successfully!</Text>
          <Text style={styles.urlText} numberOfLines={2}>
            {uploadedUrl}
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    alignItems: "center",
    padding: 24,
    backgroundColor: "#f5f7fb",
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: "#1f2937",
    marginBottom: 24,
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 16,
  },
  buttonWrap: {
    flex: 1,
  },
  preview: {
    width: 280,
    height: 220,
    borderRadius: 12,
    marginVertical: 16,
    borderWidth: 1,
    borderColor: "#dee2e6",
  },
  section: {
    width: "100%",
    marginVertical: 8,
  },
  coordBox: {
    backgroundColor: "#e8f5e9",
    borderRadius: 8,
    padding: 12,
    width: "100%",
    marginVertical: 8,
  },
  coordText: {
    fontSize: 14,
    color: "#2e7d32",
    fontFamily: "monospace",
  },
  successBox: {
    backgroundColor: "#e3f2fd",
    borderRadius: 8,
    padding: 12,
    width: "100%",
    marginTop: 16,
  },
  successText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#1565c0",
    marginBottom: 4,
  },
  urlText: {
    fontSize: 11,
    color: "#1976d2",
    fontFamily: "monospace",
  },
});