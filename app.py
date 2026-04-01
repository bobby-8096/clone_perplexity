from flask import Flask, request, jsonify, send_from_directory, Response, stream_with_context
from google import genai
from google.genai import types
import os
import json
import base64
import mimetypes

app = Flask(__name__, static_folder='.', static_url_path='')

API_KEY = "AIzaSyAqt-sSMb5W3LpiZlA5tTylpvu9duuOaNE"
client = genai.Client(api_key=API_KEY)

AVAILABLE_MODELS = {
    "gemini-2.5-flash": "Gemini 2.5 Flash",
    "gemini-2.0-flash": "Gemini 2.0 Flash",
    "gemini-1.5-flash": "Gemini 1.5 Flash",
    "gemini-1.5-pro":   "Gemini 1.5 Pro",
}

@app.route('/')
def index():
    return send_from_directory('.', 'index.html')

@app.route('/<path:filename>')
def static_files(filename):
    return send_from_directory('.', filename)

@app.route('/api/models', methods=['GET'])
def get_models():
    return jsonify(AVAILABLE_MODELS)

@app.route('/api/chat', methods=['POST'])
def chat():
    # Support both JSON and multipart (for images)
    if request.content_type and 'multipart/form-data' in request.content_type:
        user_message = request.form.get('message', '').strip()
        session_id   = request.form.get('session_id', 'default')
        model_id     = request.form.get('model', 'gemini-2.5-flash')
        history_raw  = request.form.get('history', '[]')
        history      = json.loads(history_raw)
        image_file   = request.files.get('image')
    else:
        data         = request.json or {}
        user_message = data.get('message', '').strip()
        session_id   = data.get('session_id', 'default')
        model_id     = data.get('model', 'gemini-2.5-flash')
        history      = data.get('history', [])
        image_file   = None

    if model_id not in AVAILABLE_MODELS:
        model_id = 'gemini-2.5-flash'

    if not user_message and not image_file:
        return jsonify({'error': 'No message or media provided'}), 400

    try:
        # Build conversation history
        contents = []
        for msg in history:
            role = msg.get('role', 'user')
            text = msg.get('text', '')
            contents.append(
                types.Content(role=role, parts=[types.Part(text=text)])
            )

        # Build current user parts
        current_parts = []
        if user_message:
            current_parts.append(types.Part(text=user_message))

        # Attach image if provided
        if image_file:
            img_bytes = image_file.read()
            mime_type = image_file.content_type or 'image/jpeg'
            current_parts.append(
                types.Part(
                    inline_data=types.Blob(
                        mime_type=mime_type,
                        data=img_bytes
                    )
                )
            )

        contents.append(types.Content(role='user', parts=current_parts))

        def generate():
            full_response = ''
            try:
                for chunk in client.models.generate_content_stream(
                    model=model_id,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=(
                            "You are A2Z, a powerful AI search and assistant. "
                            "Give clear, helpful, well-structured answers. "
                            "Use markdown formatting where appropriate. "
                            "If an image is provided, analyse it thoroughly."
                        ),
                        temperature=0.7,
                        max_output_tokens=8192,
                    )
                ):
                    if chunk.text:
                        full_response += chunk.text
                        yield f"data: {json.dumps({'chunk': chunk.text})}\n\n"

                yield f"data: {json.dumps({'done': True, 'full': full_response})}\n\n"
            except Exception as e:
                yield f"data: {json.dumps({'error': str(e)})}\n\n"

        return Response(
            stream_with_context(generate()),
            mimetype='text/event-stream',
            headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'}
        )

    except Exception as e:
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    print("=" * 50)
    print("  A2Z AI Search — Flask + Gemini Backend")
    print("  http://localhost:5000")
    print("=" * 50)
    app.run(debug=True, port=5000, threaded=True)
