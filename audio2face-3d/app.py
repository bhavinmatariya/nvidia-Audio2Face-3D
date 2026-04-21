#!/usr/bin/env python3
"""
Audio2Face-3D Gradio UI for Hugging Face Spaces
Converts audio to facial animation blendshapes using NVIDIA ACE Audio2Face-3D API
"""

import gradio as gr
import asyncio
import os
import tempfile
import pandas as pd
from pathlib import Path
import scipy.io.wavfile
from datetime import datetime

# Import Audio2Face-3D client modules
from a2f_client import Audio2FaceClient, load_config

# Default configuration templates
DEFAULT_CONFIGS = {
    "claire": "configs/config_claire.yml",
    "james": "configs/config_james.yml", 
    "mark": "configs/config_mark.yml"
}

# Default Function ID
DEFAULT_FUNCTION_ID = "8efc55f5-6f00-424e-afe9-26212cd2c630"

def process_audio(
    audio_file,
    character_preset,
    emotion_strength,
    upper_face_strength,
    lower_face_strength,
    progress=gr.Progress()
):
    """
    Process audio file through Audio2Face-3D API and return results
    
    Args:
        audio_file: Path to uploaded audio file
        character_preset: Character configuration (claire/james/mark)
        emotion_strength: Emotion intensity (0.0-2.0)
        upper_face_strength: Upper face motion strength (0.0-2.0)
        lower_face_strength: Lower face motion strength (0.0-2.0)
        progress: Gradio progress tracker
        
    Returns:
        Tuple of (status_message, animation_csv, smoothed_emotion_csv, input_emotion_csv, output_audio)
    """
    
    # Hardcoded API key
    api_key = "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"
    
    # Use default function ID
    function_id = DEFAULT_FUNCTION_ID
    
    # Validate inputs
    if not audio_file:
        return "❌ Please upload an audio file", None, None, None, None
    
    progress(0, desc="Initializing...")
    
    try:
        # Load character configuration
        config_path = DEFAULT_CONFIGS.get(character_preset.lower())
        if not config_path or not os.path.exists(config_path):
            return f"❌ Configuration file not found for {character_preset}", None, None, None, None
        
        progress(0.1, desc="Loading configuration...")
        config = load_config(config_path)
        
        # Update config with user parameters
        config['post_processing_parameters']['emotion_strength'] = emotion_strength
        config['face_parameters']['upperFaceStrength'] = upper_face_strength
        config['face_parameters']['lowerFaceStrength'] = lower_face_strength
        
        # Initialize client
        progress(0.2, desc="Connecting to Audio2Face-3D API...")
        client = Audio2FaceClient(api_key=api_key, function_id=function_id)
        
        # Process audio
        progress(0.3, desc="Uploading audio and processing...")
        result = asyncio.run(client.process_audio(audio_file, config, progress_callback=progress))
        
        if result['status'] != 'success':
            return f"❌ Processing failed: {result.get('message', 'Unknown error')}", None, None, None, None
        
        progress(0.9, desc="Preparing outputs...")
        
        # Create output directory with exact same naming as command-line
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        output_dir = Path(tempfile.gettempdir()) / timestamp
        output_dir.mkdir(exist_ok=True)
        
        # Save animation frames (blendshapes) - exact name from command
        animation_csv_path = output_dir / "animation_frames.csv"
        if result.get('animation_frames'):
            df_animation = pd.DataFrame(result['animation_frames'])
            df_animation.to_csv(animation_csv_path, index=False)
        
        # Save A2F smoothed emotion output - exact name from command
        a2f_smoothed_csv_path = output_dir / "a2f_smoothed_emotion_output.csv"
        if result.get('a2f_smoothed_emotions'):
            df_smoothed = pd.DataFrame(result['a2f_smoothed_emotions'])
            df_smoothed.to_csv(a2f_smoothed_csv_path, index=False)
        
        # Save input emotions - exact name from command
        input_emotions_csv_path = output_dir / "a2f_input_emotions.csv"
        if result.get('input_emotions'):
            df_input = pd.DataFrame(result['input_emotions'])
            df_input.to_csv(input_emotions_csv_path, index=False)
        
        # Save output audio - exact name from command
        output_audio_path = output_dir / "out.wav"
        if result.get('audio_data') is not None and result.get('audio_header'):
            scipy.io.wavfile.write(
                str(output_audio_path),
                result['audio_header']['sample_rate'],
                result['audio_data']
            )
        
        progress(1.0, desc="Complete!")
        
        status_msg = f"""
        ✅ **Processing Complete!**
        
        - **Character**: {character_preset.title()}
        - **Animation Frames**: {len(result.get('animation_frames', []))}
        - **Blendshapes**: {len(result.get('blendshape_names', []))}
        - **Duration**: {result.get('duration', 'N/A')} seconds
        - **Output Directory**: `{output_dir.name}`
        
        📥 Download the files below (same as command-line output):
        """
        
        return (
            status_msg,
            str(animation_csv_path) if animation_csv_path.exists() else None,
            str(a2f_smoothed_csv_path) if a2f_smoothed_csv_path.exists() else None,
            str(input_emotions_csv_path) if input_emotions_csv_path.exists() else None,
            str(output_audio_path) if output_audio_path.exists() else None
        )
        
    except Exception as e:
        return f"❌ Error: {str(e)}", None, None, None, None


def create_demo():
    """Create Gradio interface"""
    
    with gr.Blocks(title="Audio2Face-3D", theme=gr.themes.Soft()) as demo:
        gr.Markdown("""
        # 🎭 Audio2Face-3D by NVIDIA ACE
        
        Convert audio to facial animation blendshapes using AI. Upload your audio file and get ARKit-compatible 
        blendshape data for 3D character animation.
        
        ### 🚀 Quick Start:
        1. Upload an audio file (WAV format, 16-bit PCM, mono recommended)
        2. Select a character preset
        3. Adjust parameters (optional)
        4. Click **Generate Animation**
        
        ---
        """)
        
        with gr.Row():
            with gr.Column(scale=1):
                gr.Markdown("### 🎤 Audio Input")
                audio_input = gr.Audio(
                    label="Upload Audio File",
                    type="filepath",
                    sources=["upload"],
                    format="wav"
                )
                
                character_preset = gr.Radio(
                    choices=["Claire", "James", "Mark"],
                    value="Claire",
                    label="Character Preset",
                    info="Pre-configured character settings"
                )
                
                with gr.Accordion("Advanced Parameters", open=False):
                    emotion_strength = gr.Slider(
                        minimum=0.0,
                        maximum=2.0,
                        value=0.6,
                        step=0.1,
                        label="Emotion Strength",
                        info="Controls emotion intensity"
                    )
                    upper_face_strength = gr.Slider(
                        minimum=0.0,
                        maximum=2.0,
                        value=1.0,
                        step=0.1,
                        label="Upper Face Strength",
                        info="Eyes, brows motion intensity"
                    )
                    lower_face_strength = gr.Slider(
                        minimum=0.0,
                        maximum=2.0,
                        value=1.25,
                        step=0.05,
                        label="Lower Face Strength",
                        info="Mouth, jaw motion intensity"
                    )
                
                generate_btn = gr.Button("🎬 Generate Animation", variant="primary", size="lg")
            
            with gr.Column(scale=1):
                gr.Markdown("### 📊 Results")
                status_output = gr.Markdown(value="*Waiting for input...*")
                
                gr.Markdown("### 📥 Downloads (Same as Command-line)")
                animation_file = gr.File(label="animation_frames.csv")
                smoothed_emotion_file = gr.File(label="a2f_smoothed_emotion_output.csv")
                input_emotion_file = gr.File(label="a2f_input_emotions.csv")
                
                gr.Markdown("### 🔊 Audio Output")
                audio_output = gr.Audio(label="out.wav", type="filepath")
        
        # Event handler
        generate_btn.click(
            fn=process_audio,
            inputs=[
                audio_input,
                character_preset,
                emotion_strength,
                upper_face_strength,
                lower_face_strength
            ],
            outputs=[status_output, animation_file, smoothed_emotion_file, input_emotion_file, audio_output]
        )
        
        gr.Markdown("""
        ---
        ### 📖 About
        
        **Audio2Face-3D** uses NVIDIA ACE (Avatar Cloud Engine) to generate realistic facial animations from audio.
        The output includes:
        - **Blendshape weights**: ARKit-compatible facial animation data
        - **Emotion data**: Detected emotions over time (joy, sadness, anger, etc.)
        - **Processed audio**: Synchronized audio output
        
        ---
        *Built with ❤️ using Gradio and NVIDIA ACE*
        """)
    
    return demo


if __name__ == "__main__":
    # Create configs directory if it doesn't exist
    os.makedirs("configs", exist_ok=True)
    
    # Launch the app
    demo = create_demo()
    demo.launch(
        server_name="0.0.0.0",
        server_port=7860,
        share=False
    )