import { BaseImage } from "@ngrok/webernetes";
export { createSimulation } from "../src/index.js";

// An app that exits with code 3 because its configuration is missing.
export class BaseImageForTests extends BaseImage {
  static imageName = "example/crashy";
  static imageVersion = "1.0";
  defaultCommand = ["app"];
  async exec(ctx, argv) {
    if (argv[0] !== "app") return super.exec(ctx, argv);
    ctx.writeStdout(`starting attempt ${ctx.container.restartCount + 1}\n`);
    if (!ctx.env.get("DATABASE_URL")) {
      ctx.writeStderr("fatal: DATABASE_URL is not set\n");
      return 3;
    }
    ctx.writeStdout("connected\n");
    return await ctx.waitUntilKilled();
  }
}
