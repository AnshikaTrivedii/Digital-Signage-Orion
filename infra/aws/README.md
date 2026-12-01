# Orion production on AWS

Production runs in the `Orion` CloudFormation stack in `ap-south-1`. The dashboard is hosted by Amplify at `https://orion-spectra.com`. The API uses `https://api.orion-spectra.com`; private media remains on S3 and CloudFront.

## Architecture

- One `db.t4g.small` PostgreSQL RDS instance, Single-AZ, in isolated database subnets. The subnet group covers two AZs as RDS requires, but only one database instance runs.
- One `t4g.small` EC2 instance at baseline, with API and worker containers together. A single Auto Scaling group can grow to three instances. Each instance is in a public subnet with a public IPv4 address and has no NAT dependency.
- HTTPS Application Load Balancer with regional WAF. The API port is reachable only from the ALB security group. SSH port 22 is open for key-only debugging with the `orion-debug` EC2 key pair. The WAF IP rate rule excludes `/api/player/` to avoid blocking many displays behind one public IP.
- SQS proof-of-play queue, ECR images, SSM image pointers, CloudWatch logs and alarms, Secrets Manager, and Amplify SSR are retained. API migrations run through SSM on an app instance; there is no CodeBuild migrator.

The AWS account also has a monthly `Orion-All-In-100` cost budget, including tax, with actual alerts at 70%, 85%, and 100% and a forecast alert at 100%. Alerts go to the account billing email. This is a spending target, not a service cap; scale-out and media traffic can increase the bill.

## Two-phase backend replacement

The CDK stack supports `-c backendPhase=teardown` and `-c backendPhase=active`. The teardown phase removes old API/worker Auto Scaling groups, ALB, API CloudFront, WAF, CodeBuild migrator, and NAT. It retains RDS, media, Amplify, queues, ECR, and secrets. The active phase creates the combined replacement backend. Never deploy the active phase before the ACM certificate for `api.orion-spectra.com` is `ISSUED`.

CDK requires `-c rootDomain=orion-spectra.com` and, for the active phase, `-c apiCertificateArn=<ap-south-1 ACM ARN>`. Keep the RDS snapshot restore override in the CDK source unless a CloudFormation diff proves removing it will not replace the live database.

The manual November 20 RDS restore contained historical proof-of-play logs absent from the stack database. Those logs are preserved in the manual snapshot `orion-manual-before-simplify-20261201`; the December 1 stack database has its own snapshot `orion-before-simplify-20261201`. CMS tables matched between the databases. The manual instance was removed to stop its compute charge. Historical raw logs remain archived, not visible in current CMS reports, which have 30-day retention.

## Deploy

GitHub Actions deploys the active CDK stack, builds ARM64 API and worker images, runs migrations through SSM, updates `/orion/api-image` and `/orion/worker-image`, then refreshes the `orion-app` Auto Scaling group. The workflow is `.github/workflows/deploy-aws.yml` and runs on pushes to `main` or manual dispatch.

GitHub production environment needs `AWS_DEPLOY_ROLE_ARN`, `CLOUDFRONT_PUBLIC_KEY`, and `AMPLIFY_GITHUB_TOKEN`; `PLAYER_RELEASE_CERT_SHA256`, `ROOT_DOMAIN`, and `API_CERTIFICATE_ARN` should also be configured. The workflow defaults to the current domain and certificate ARN but fails if that certificate is not yet issued. Amplify must rebuild after `NEXT_PUBLIC_API_URL` changes so browser code uses the new API hostname.

DNS at GoDaddy:

1. Add the CNAME supplied by ACM to validate `api.orion-spectra.com`.
2. After the active stack deploy, add `api` CNAME to the `ApiDnsTarget` CloudFormation output.
3. Keep the existing Amplify apex and `www` records for `orion-spectra.com`.

For SSH, use the existing private key matching the imported `orion-debug` public key: `ssh -i ~/.ssh/id_rsa ec2-user@<instance-public-ip>`. SSM Session Manager remains available for routine diagnostics. Do not store private keys in this repository.

## Verification

- Check `https://api.orion-spectra.com/api/ready`, the dashboard login and media upload/download, API/worker systemd services, and SQS backlog.
- Simulate at least 500 players using real heartbeat, sync, and proof-of-play intervals for 30 minutes. Check API latency/errors, instance CPU/memory, RDS load, queue drain, and WAF blocks. Then trigger scale-out above 500 and check new instance health.
- Confirm one available RDS instance, one baseline app instance, no NAT, and no old backend resources. Review the all-in Cost Explorer forecast after a full day.
