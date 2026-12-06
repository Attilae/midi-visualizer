# Image preparation evaluation

## Current implementation

The demo uses the OpenRouter Chat Completions API for image understanding and a strict structured scene proposal. `OPENROUTER_MODEL` defaults to `openai/gpt-4.1` and can be changed in the server environment. The adapter accepts a normalized image and an artistic direction, proposes one to six object polygons, selects a bounded motion behavior for each, and assigns CC numbers, note ranges, depth, strength, and pivots. Runtime schemas validate the result. One repair attempt is allowed for malformed output. Requests require parameter support from the routed provider (`provider.require_parameters: true`). Credentials use `OPENROUTER_API_KEY` on the server only. Images pass through OpenRouter to the selected model provider; provider retention settings must be evaluated before sensitive uploads.

The browser clips image layers from these polygons, builds deformable Three.js planes, and fills removed background regions by propagating nearby unmasked colors. That fill is a bounded local approximation, not an AI image edit. The UI identifies AI outlines as approximate and offers manual correction.

The model emits data only. The browser does not execute generated code or shaders. All animation behavior is implemented in the local runtime.

## What has been established

- The adapter's authenticated image request shape, structured-output configuration, malformed-response retry, and authentication failure handling have automated tests with a mocked transport.
- The local API decodes and normalizes real PNG data, validates dimensions, produces a scene from a test planner, exposes status, and deletes/cancels jobs in integration tests.
- The renderer runs in desktop Chrome using original example images. A real frame-by-frame browser encode has completed; final validation details are in `demo-validation.md`.

No live OpenRouter request has been made for this implementation. No usable key was supplied or configured in the project. Image-specific recognition quality, provider latency, billing, and contour accuracy are therefore unmeasured. Do not interpret prepared examples as a successful provider benchmark.

## Why the first build uses polygon extraction

It exercises the image-to-motion-to-input contract without committing to a second provider before measuring quality. It also makes every region editable and lets the same runtime support later pixel masks. This is a reduced first implementation of roadmap milestone 0: clean segmentation and background repair remain open.

Before claiming arbitrary-image readiness, benchmark the same flower illustration, geometric poster, and landscape photograph with a configured provider. For each, capture original dimensions, actual model ID, request duration, token usage/cost, region accuracy, moving-edge artifacts, failure/retry rate, and a short performance export. Add a photograph with hair/transparency or overlapping objects to expose contour failures.

Compare at least one dedicated segmentation service/model against polygon outlines, and one generative repair path against local fill. Keep the same browser scene and mapping evaluator so the comparison measures extraction rather than animation changes. Review provider-specific image retention and pricing when selecting that service.

## References

- [OpenRouter image inputs](https://openrouter.ai/docs/guides/overview/multimodal/image-understanding)
- [OpenRouter structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs)
- [SAM 2 segmentation reference](https://github.com/facebookresearch/sam2)
- [Mediabunny media writing](https://mediabunny.dev/guide/writing-media-files)
