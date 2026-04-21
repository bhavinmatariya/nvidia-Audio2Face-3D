# 🎭 Audio2Face-3D Gradio UI

A web interface for NVIDIA's Audio2Face-3D API. Convert audio to facial animation blendshapes with a simple drag-and-drop UI.

## 🚀 Quick Start

### Local Setup

```bash
# 1. Install dependencies
pip install -r requirements.txt

# 2. Install NVIDIA ACE protobuf package
pip install Audio2Face-3D-Samples/proto/sample_wheel/nvidia_ace-1.2.0-py3-none-any.whl

# 3. Run the app
python app.py
```

Visit `http://localhost:7860`

### Deploy to Hugging Face Spaces

1. Create a new Space on [Hugging Face](https://huggingface.co/new-space)
2. Select **Gradio** as SDK
3. Upload these files:
   - `app.py`
   - `a2f_client.py`
   - `requirements.txt`
   - `configs/` folder
   - `nvidia_ace-1.2.0-py3-none-any.whl` (from Audio2Face-3D-Samples/proto/sample_wheel/)
4. Add to `requirements.txt`: `nvidia_ace-1.2.0-py3-none-any.whl`
5. Push and wait for build

## 📋 Requirements

- **NGC API Key**: Get from [NVIDIA NGC Catalog](https://catalog.ngc.nvidia.com/)
- **Function ID**: Audio2Face-3D function ID from NGC
- **Audio**: WAV format, 16-bit PCM, mono recommended

## 🎯 Features

- 🎤 Drag & drop audio upload
- 🎨 Character presets (Claire, James, Mark)
- 🎛️ Adjustable parameters (emotion, face strength)
- 📊 ARKit-compatible blendshape output
- 😊 Emotion detection
- 📥 CSV and audio downloads

## 📊 Output

- **blendshapes.csv** - 52 ARKit blendshapes per frame
- **emotions.csv** - Emotion values over time
- **output_audio.wav** - Processed audio

## 🔧 Configuration

Character presets in `configs/`:
- `config_claire.yml` - Balanced, natural
- `config_james.yml` - Subtle, professional
- `config_mark.yml` - Energetic, expressive

## 🐳 Docker

```bash
docker build -t audio2face-3d .
docker run -p 7860:7860 audio2face-3d
```

## 🐛 Troubleshooting

**ModuleNotFoundError: nvidia_ace**
```bash
pip install Audio2Face-3D-Samples/proto/sample_wheel/nvidia_ace-1.2.0-py3-none-any.whl
```

**Authentication Error**
- Verify NGC API key and Function ID

**Audio Format Error**
- Use WAV, 16-bit PCM, mono, 16-48kHz

## 📄 License

Apache 2.0

## 🔗 Resources

- [NVIDIA ACE Docs](https://docs.nvidia.com/ace/)
- [Audio2Face-3D Samples](https://github.com/NVIDIA/Audio2Face-3D-Samples)
- [ARKit Blendshapes](https://developer.apple.com/documentation/arkit/arfaceanchor/blendshapelocation)
