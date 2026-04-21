# NVIDIA Audio2Face-3D Demo

A Three.js web application for visualizing NVIDIA Audio2Face-3D lip-sync animations with real-time audio playback.

## 🎯 Features

- **3D Face Animation**: Loads and displays a GLB face model (with FBX fallback) with morph target (blendshape) animation
- **Audio Synchronization**: Plays audio file (`out.wav`) in sync with animation frames
- **CSV Data Parsing**: Reads animation frame data from `animation_frames.csv` (ARKit blendshapes)
- **Optional Emotion Scaling**: Uses `a2f_smoothed_emotion_output.csv` to enhance expressions based on emotions
- **Interactive Controls**: Play, Pause, Reset, and clickable progress bar
- **Camera Controls**: Drag to rotate, scroll to zoom (OrbitControls)

## 📁 Project Structure

```
nvidia Audio2Face-3D demo/
├── public/
│   ├── face.glb                          # 3D face model (GLB format - primary)
│   ├── jake_jill_face_model.fbx          # 3D face model (FBX format - fallback)
│   ├── jake_jill_face_texture.png        # Face texture image (for FBX model)
│   ├── animation_frames.csv              # Animation data from Audio2Face
│   ├── out.wav                           # Voice audio file
│   └── a2f_smoothed_emotion_output.csv   # Optional: emotion intensities
├── src/
│   ├── main.js                           # Entry point, Three.js scene setup
│   ├── csvParser.js                      # CSV loading and parsing
│   ├── audioSync.js                      # Audio playback and time tracking
│   └── animationPlayer.js                # Morph target animation logic
├── docs/                                 # Documentation files
├── index.html                            # HTML with canvas and UI
├── package.json                          # Dependencies and scripts
├── vite.config.js                        # Vite configuration
└── README.md                             # This file
```

## 🚀 Quick Start

### 1. Install Dependencies

```bash
npm install
```

This installs:
- `three` - 3D graphics library
- `papaparse` - CSV parsing
- `vite` - Development server

### 2. Place Your Files

Copy your NVIDIA Audio2Face-3D generated files into the `public/` folder:

- **`animation_frames.csv`** - ARKit-style blendshape weights per frame ✅ (You have this)
- **`out.wav`** - The voice audio file ✅ (You have this)
- **`a2f_smoothed_emotion_output.csv`** - (Optional) Emotion intensities per frame ✅ (You have this)
- **`face.glb`** - 3D face model (GLB format - primary) ⚠️ **Optional if you have FBX**
- **`jake_jill_face_model.fbx`** - 3D face model (FBX format - fallback) ✅ (You have this)
- **`jake_jill_face_texture.png`** - Face texture image (for FBX model) ✅ (You have this)

**📋 Model Loading Priority**: The app tries to load models in this order:
1. **GLB**: `face.glb` (primary - tried first)
2. **FBX**: `jake_jill_face_model.fbx` (fallback if GLB fails or has no morph targets)

**💡 Texture Support**: The FBX model automatically loads the texture from `jake_jill_face_texture.png`. Make sure both files are in the `public/` folder if using FBX.

**Note**: The app will still run without models - you can test audio playback and CSV loading. The browser console will list all required blendshapes and show UV coordinate information for texture debugging.

### 3. Run Development Server

```bash
npm run dev
```

The application will open at `http://localhost:5173` in your browser.

### 4. Use the Controls

- **Play**: Start audio and animation
- **Pause**: Pause playback
- **Reset**: Restart from beginning
- **Progress Bar**: Click to seek to a specific time
- **Camera**: Drag to rotate, scroll to zoom

## 📝 File Format Requirements

### `animation_frames.csv`

Expected format:
```csv
time_code,JawOpen,MouthSmileLeft,MouthSmileRight,EyeBlinkLeft,EyeBlinkRight,...
0.000,0.0,0.2,0.2,0.0,0.0,...
0.033,0.3,0.2,0.2,0.1,0.1,...
...
```

- First column: `time_code` (in seconds)
- Remaining columns: Blendshape names matching ARKit conventions
- Values: 0.0 to 1.0 (blendshape weight)

### `a2f_smoothed_emotion_output.csv` (Optional)

Expected format:
```csv
time_code,joy,sadness,anger,fear,surprise,...
0.000,0.5,0.0,0.0,0.0,0.1,...
0.033,0.6,0.0,0.0,0.0,0.0,...
...
```

- First column: `time_code` (in seconds)
- Remaining columns: Emotion names (e.g., `joy`, `sadness`)
- Values: 0.0 to 1.0 (emotion intensity)
- Used to scale expressions (e.g., boost smile when joy > 0.5)

### `face.glb` (Primary)

- GLB (binary GLTF) file format (tried first)
- Must contain at least one mesh with morph targets
- If the GLB has no morph targets, the app will automatically fall back to FBX
- Morph target names should match CSV column names (case-insensitive matching supported)
- If morph targets aren't named, the code will attempt to match by index order
- Preferred format due to better morph target support

### `jake_jill_face_model.fbx` (Fallback)

- FBX format face model (used if GLB fails or has no morph targets)
- Must contain at least one mesh with morph targets
- Morph target names should match CSV column names (case-insensitive matching supported)
- If morph targets aren't named, the code will attempt to match by index order
- Texture: Automatically loads `jake_jill_face_texture.png` from the same folder
- UV coordinates: The model's UV mapping should match the texture layout

## 🔧 Configuration

### Camera Position

Default camera position is set in `src/main.js`:
```javascript
camera.position.set(0, 1.6, 2.5); // x, y, z
```

Adjust if your model is positioned differently.

### Model Scaling

The code automatically centers and scales the model. If you need manual scaling, edit `loadFaceModel()` in `src/main.js`.

### Animation Frame Rate

The player syncs frames based on `audio.currentTime`. No fixed FPS - it interpolates between CSV frames based on audio timing.

## 🐛 Troubleshooting

### "No mesh with morph targets found"

- Ensure your `face.glb` (or `jake_jill_face_model.fbx` fallback) contains a mesh with morph targets
- If GLB has no morph targets, the app will automatically try FBX
- Check that the GLB/FBX file is valid (try opening it in a 3D viewer like Blender)
- Verify the model file is in the `public/` folder

### "Morph target not found: [name]"

- The CSV column name doesn't match any morph target in the GLB/FBX model
- Check morph target names in your model (may need to export with explicit names)
- The code tries case-insensitive and normalized matching, but exact name matching is preferred
- For FBX models (fallback), morph targets are matched by index order if names don't match

### Audio doesn't play

- Browser autoplay policies may block audio - user must click Play button first
- Ensure `out.wav` is a valid audio file
- Check browser console for audio errors

### Animation not syncing

- Verify `time_code` in CSV matches audio duration
- Check that CSV timestamps are in seconds (not milliseconds)
- Ensure audio file is the same one used to generate the animation

## 📦 Build for Production

```bash
npm run build
```

Outputs to `dist/` folder. Serve with any static file server.

## 🎨 Customization

### Styling

Edit `index.html` to customize the UI appearance.

### Emotion Scaling

Modify `applyWeights()` in `src/animationPlayer.js` to change how emotions affect expressions:
```javascript
// Current: boost by up to 30% when joy is high
emotionScale = 1.0 + emotionData.joy * 0.3;
```

### Lighting

Adjust lights in `initScene()` in `src/main.js`.

## 📚 Dependencies

- **Three.js** (v0.160.0) - 3D graphics library
- **PapaParse** (v5.4.1) - CSV parsing
- **Vite** (v5.0.0) - Build tool and dev server

All dependencies are MIT licensed (open-source, free).

## 🆘 Support

If you encounter issues:
1. Check browser console for errors
2. Verify all files are in the `public/` folder
3. Ensure CSV format matches expected structure
4. Test that `face.glb` (or `jake_jill_face_model.fbx` fallback) loads correctly in other viewers
5. Check console for UV coordinate ranges if texture alignment issues occur (FBX models only)
6. Try `window.testTextureFlip()` in console if texture appears upside down (FBX models only)

## 📄 License

MIT - Free to use and modify.

