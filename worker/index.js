/**
 * Static asset worker for the Aftershock analyzer.
 *
 * The analysis runs entirely in the browser, so the edge layer serves the
 * prebuilt bundle and nothing else. No bindings, no data plane, no secrets.
 */
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
