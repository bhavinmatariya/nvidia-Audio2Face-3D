import grpc
import asyncio
import yaml
import numpy as np
import scipy.io.wavfile
import warnings
from typing import Dict, List, Optional, Callable
from pathlib import Path

# Suppress WAV file warnings
warnings.filterwarnings('ignore', category=scipy.io.wavfile.WavFileWarning)

# Import protobuf definitions
try:
    from nvidia_ace.services.a2f_controller.v1_pb2_grpc import A2FControllerServiceStub
    from nvidia_ace.controller.v1_pb2 import AudioStream, AudioStreamHeader
    from nvidia_ace.a2f.v1_pb2 import (
        AudioWithEmotion,
        EmotionPostProcessingParameters,
        FaceParameters,
        BlendShapeParameters
    )
    from nvidia_ace.audio.v1_pb2 import AudioHeader
    from nvidia_ace.animation_data.v1_pb2 import AnimationData, AnimationDataStreamHeader
    from nvidia_ace.emotion_with_timecode.v1_pb2 import EmotionWithTimeCode
    from nvidia_ace.emotion_aggregate.v1_pb2 import EmotionAggregate
except ImportError:
    raise ImportError(
        "NVIDIA ACE protobuf modules not found. "
        "Please install: pip install nvidia-ace"
    )

# Constants
GRPC_URI = "grpc.nvcf.nvidia.com:443"
BITS_PER_SAMPLE = 16
CHANNEL_COUNT = 1
AUDIO_FORMAT = AudioHeader.AUDIO_FORMAT_PCM

EMOTION_KEYS = [
    "amazement", "anger", "cheekiness", "disgust", "fear",
    "grief", "joy", "outofbreath", "pain", "sadness"
]


def load_config(config_path: str) -> Dict:
    """Load YAML configuration file"""
    with open(config_path, 'r') as f:
        return yaml.safe_load(f)


def create_secure_channel(api_key: str, function_id: str) -> grpc.aio.Channel:
    """Create secure gRPC channel with authentication"""
    
    def metadata_callback(context, callback):
        metadata = [
            ("function-id", function_id),
            ("authorization", f"Bearer {api_key}")
        ]
        callback(metadata, None)
    
    # Create SSL credentials
    creds = grpc.ssl_channel_credentials()
    
    # Add authentication metadata
    auth_creds = grpc.metadata_call_credentials(metadata_callback)
    composite_creds = grpc.composite_channel_credentials(creds, auth_creds)
    
    # Create secure channel
    channel = grpc.aio.secure_channel(GRPC_URI, composite_creds)
    
    return channel


class Audio2FaceClient:
    """Client for Audio2Face-3D API"""
    
    def __init__(self, api_key: str, function_id: str):
        """
        Initialize Audio2Face-3D client
        
        Args:
            api_key: NGC API key
            function_id: NVCF function ID
        """
        self.api_key = api_key
        self.function_id = function_id
        self.channel = None
        self.stub = None
    
    async def process_audio(
        self,
        audio_file_path: str,
        config: Dict,
        progress_callback: Optional[Callable] = None
    ) -> Dict:
        """
        Process audio file and return animation data
        
        Args:
            audio_file_path: Path to audio file
            config: Configuration dictionary
            progress_callback: Optional progress callback function
            
        Returns:
            Dictionary with animation frames, emotions, and audio data
        """
        try:
            # Create channel and stub
            self.channel = create_secure_channel(self.api_key, self.function_id)
            self.stub = A2FControllerServiceStub(self.channel)
            
            # Read audio file
            if progress_callback:
                progress_callback(0.35, desc="Reading audio file...")
            
            samplerate, audio_data = scipy.io.wavfile.read(audio_file_path)
            
            # Calculate duration
            duration = len(audio_data) / samplerate
            
            # Create bidirectional stream
            if progress_callback:
                progress_callback(0.4, desc="Creating stream...")
            
            stream = self.stub.ProcessAudioStream()
            
            # Start write and read tasks
            write_task = asyncio.create_task(
                self._write_to_stream(stream, samplerate, audio_data, config)
            )
            read_task = asyncio.create_task(
                self._read_from_stream(stream, progress_callback)
            )
            
            # Wait for both tasks
            await write_task
            result = await read_task
            
            # Add duration to result
            result['duration'] = f"{duration:.2f}"
            result['status'] = 'success'
            
            return result
            
        except grpc.aio.AioRpcError as e:
            return {
                'status': 'error',
                'message': f"gRPC Error: {e.code()} - {e.details()}"
            }
        except Exception as e:
            return {
                'status': 'error',
                'message': str(e)
            }
        finally:
            if self.channel:
                await self.channel.close()
    
    async def _write_to_stream(
        self,
        stream,
        samplerate: int,
        audio_data: np.ndarray,
        config: Dict
    ):
        """Write audio data to stream"""
        
        # Send header first
        audio_stream_header = AudioStream(
            audio_stream_header=AudioStreamHeader(
                audio_header=AudioHeader(
                    samples_per_second=samplerate,
                    bits_per_sample=BITS_PER_SAMPLE,
                    channel_count=CHANNEL_COUNT,
                    audio_format=AUDIO_FORMAT
                ),
                emotion_post_processing_params=EmotionPostProcessingParameters(
                    **config.get('post_processing_parameters', {})
                ),
                face_params=FaceParameters(
                    float_params=config.get('face_parameters', {})
                ),
                blendshape_params=BlendShapeParameters(
                    bs_weight_multipliers=config.get('blendshape_parameters', {}).get('multipliers', {}),
                    bs_weight_offsets=config.get('blendshape_parameters', {}).get('offsets', {})
                )
            )
        )
        
        await stream.write(audio_stream_header)
        
        # Send audio data in chunks
        chunk_size = samplerate  # 1 second chunks
        for i in range(0, len(audio_data), chunk_size):
            chunk = audio_data[i:i + chunk_size]
            
            # First chunk includes emotions
            if i == 0:
                emotion_list = []
                emotion_config = config.get('emotion_with_timecode_list', {})
                for emotion_data in emotion_config.values():
                    emotion_list.append(
                        EmotionWithTimeCode(
                            emotion=emotion_data.get('emotions', {}),
                            time_code=emotion_data.get('time_code', 0.0)
                        )
                    )
                
                await stream.write(
                    AudioStream(
                        audio_with_emotion=AudioWithEmotion(
                            audio_buffer=chunk.astype(np.int16).tobytes(),
                            emotions=emotion_list
                        )
                    )
                )
            else:
                await stream.write(
                    AudioStream(
                        audio_with_emotion=AudioWithEmotion(
                            audio_buffer=chunk.astype(np.int16).tobytes()
                        )
                    )
                )
        
        # Send end of audio signal
        await stream.write(AudioStream(end_of_audio=AudioStream.EndOfAudio()))
    
    async def _read_from_stream(
        self,
        stream,
        progress_callback: Optional[Callable] = None
    ) -> Dict:
        """Read animation data from stream"""
        
        blendshape_names = []
        animation_frames = []
        a2f_smoothed_emotions = []
        a2e_output_emotions = []
        input_emotions = []
        audio_buffer = b''
        audio_header_data = None
        
        frame_count = 0
        
        if progress_callback:
            progress_callback(0.5, desc="Receiving animation data...")
        
        while True:
            message = await stream.read()
            
            if message == grpc.aio.EOF:
                break
            
            if message.HasField("animation_data_stream_header"):
                # Header message
                header: AnimationDataStreamHeader = message.animation_data_stream_header
                blendshape_names = list(header.skel_animation_header.blend_shapes)
                
                # Store audio header info
                audio_header_data = {
                    'sample_rate': header.audio_header.samples_per_second,
                    'bits_per_sample': header.audio_header.bits_per_sample,
                    'channels': header.audio_header.channel_count
                }
                
                if progress_callback:
                    progress_callback(0.6, desc=f"Processing {len(blendshape_names)} blendshapes...")
            
            elif message.HasField("animation_data"):
                # Animation data message
                anim_data: AnimationData = message.animation_data
                
                # Parse emotions (all three types)
                emotion_aggregate = EmotionAggregate()
                if anim_data.metadata.get("emotion_aggregate"):
                    if anim_data.metadata["emotion_aggregate"].Unpack(emotion_aggregate):
                        # A2F smoothed output (final processed emotions)
                        for emotion_tc in emotion_aggregate.a2f_smoothed_output:
                            a2f_smoothed_emotions.append({
                                'time_code': emotion_tc.time_code,
                                **dict(emotion_tc.emotion)
                            })
                        
                        # A2E output (raw emotion detection)
                        for emotion_tc in emotion_aggregate.a2e_output:
                            a2e_output_emotions.append({
                                'time_code': emotion_tc.time_code,
                                **dict(emotion_tc.emotion)
                            })
                        
                        # Input emotions (from config)
                        for emotion_tc in emotion_aggregate.input_emotions:
                            input_emotions.append({
                                'time_code': emotion_tc.time_code,
                                **dict(emotion_tc.emotion)
                            })
                
                # Parse blendshapes
                for blendshapes in anim_data.skel_animation.blend_shape_weights:
                    frame_data = {
                        'time_code': blendshapes.time_code,
                    }
                    # Add blendshape values
                    for name, value in zip(blendshape_names, blendshapes.values):
                        frame_data[name] = value
                    
                    animation_frames.append(frame_data)
                    frame_count += 1
                
                # Accumulate audio
                audio_buffer += anim_data.audio.audio_buffer
                
                if progress_callback and frame_count % 10 == 0:
                    progress_callback(
                        min(0.85, 0.6 + (frame_count / 300) * 0.25),
                        desc=f"Processed {frame_count} frames..."
                    )
            
            elif message.HasField("status"):
                # Status message
                status = message.status
                if status.code == 3:  # ERROR
                    raise Exception(f"Server error: {status.message}")
        
        # Convert audio buffer to numpy array
        audio_array = None
        if audio_buffer and audio_header_data:
            audio_array = np.frombuffer(audio_buffer, dtype=np.int16)
        
        return {
            'blendshape_names': blendshape_names,
            'animation_frames': animation_frames,
            'a2f_smoothed_emotions': a2f_smoothed_emotions,
            'a2e_output_emotions': a2e_output_emotions,
            'input_emotions': input_emotions,
            'audio_data': audio_array,
            'audio_header': audio_header_data
        }

